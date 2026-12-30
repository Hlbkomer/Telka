import Foundation
import Network
import Darwin
import os.log

let telkaTvIp = (Bundle.main.object(forInfoDictionaryKey: "TelkaTvIp") as? String)
    .flatMap { $0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : $0 } ?? "192.168.1.100"
let telkaTvRestPort = 8001
let telkaAppId = "jojplayer1.JOJPlayer"
let telkaBridgePort: UInt16 = 8090
let telkaDesktopUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"

private struct RelayConfig {
    let referer: String
    let origin: String
    let userAgent: String
}

final class CastBridgeServer: @unchecked Sendable {
    static let shared = CastBridgeServer()

    private let queue = DispatchQueue(label: "com.telka.cast.bridge")
    private let logger = Logger(subsystem: "com.telka.cast", category: "Bridge")
    private let urlSession: URLSession

    private var listener: NWListener?
    private var idleWorkItem: DispatchWorkItem?
    private var activityToken: NSObjectProtocol?
    private var castId: Int = 0
    private var currentCommand: [String: Any]?
    private var currentCommandIsRelayed: Bool = false
    private var currentCommandCreatedAt: TimeInterval = 0
    private var lastProxyAt: TimeInterval = 0
    private var tvLastSeenAt: TimeInterval = 0
    private var relayTokens: [String: RelayConfig] = [:]
    private var relayOrder: [String] = []

    var onIdleShutdown: (() -> Void)?

    private init() {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 12
        config.timeoutIntervalForResource = 30
        config.httpMaximumConnectionsPerHost = 8
        config.waitsForConnectivity = false
        self.urlSession = URLSession(configuration: config)
    }

    static func localLanIp() -> String {
        let address = "127.0.0.1"
        var ifaddr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddr) == 0, let firstAddr = ifaddr else {
            return address
        }
        defer { freeifaddrs(ifaddr) }

        var fallback = ""
        var ptr: UnsafeMutablePointer<ifaddrs>? = firstAddr
        while let current = ptr {
            let flags = Int32(current.pointee.ifa_flags)
            let isUp = (flags & IFF_UP) != 0 && (flags & IFF_LOOPBACK) == 0
            if isUp, let sa = current.pointee.ifa_addr, sa.pointee.sa_family == UInt8(AF_INET) {
                var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                if getnameinfo(sa, socklen_t(sa.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST) == 0 {
                    let ip = String(cString: host)
                    let name = String(cString: current.pointee.ifa_name)
                    if name == "en0" || name == "en1" {
                        return ip
                    }
                    if fallback.isEmpty {
                        fallback = ip
                    }
                }
            }
            ptr = current.pointee.ifa_next
        }
        return fallback.isEmpty ? address : fallback
    }

    func start(idleSeconds: TimeInterval = 45) {
        queue.async {
            do {
                try self.ensureListeningLocked()
                self.scheduleIdleShutdownLocked(seconds: idleSeconds)
            } catch {
                self.logger.error("Failed to start listener: \(error.localizedDescription)")
            }
        }
    }

    private func ensureListeningLocked() throws {
        if listener != nil {
            return
        }
        guard let nwPort = NWEndpoint.Port(rawValue: telkaBridgePort) else {
            throw NSError(domain: "TelkaCast", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid port"])
        }
        let params = NWParameters.tcp
        params.allowLocalEndpointReuse = true
        let newListener = try NWListener(using: params, on: nwPort)
        newListener.newConnectionHandler = { [weak self] connection in
            self?.handleConnection(connection)
        }
        newListener.stateUpdateHandler = { [weak self] state in
            if case .failed(let error) = state {
                self?.logger.error("Bridge listener failed: \(error.localizedDescription)")
                self?.stopListeningLocked(notify: false)
            }
        }
        newListener.start(queue: queue)
        listener = newListener
        if activityToken == nil {
            activityToken = ProcessInfo.processInfo.beginActivity(
                options: [.userInitiatedAllowingIdleSystemSleep, .latencyCritical],
                reason: "Telka Cast LAN stream relay"
            )
        }
        logger.log("Started Telka Cast bridge on port \(telkaBridgePort)")
    }

    private func scheduleIdleShutdownLocked(seconds: TimeInterval) {
        idleWorkItem?.cancel()
        let work = DispatchWorkItem { [weak self] in
            self?.stopListeningLocked(notify: true)
        }
        idleWorkItem = work
        queue.asyncAfter(deadline: .now() + seconds, execute: work)
    }

    private func stopListeningLocked(notify: Bool) {
        idleWorkItem?.cancel()
        idleWorkItem = nil
        listener?.cancel()
        listener = nil
        if let token = activityToken {
            ProcessInfo.processInfo.endActivity(token)
            activityToken = nil
        }
        logger.log("Stopped idle Telka Cast bridge")
        if notify, let cb = onIdleShutdown {
            DispatchQueue.main.async { cb() }
        }
    }

    private static func parseYoutubeUrl(_ rawUrl: String) -> (videoId: String, livePageUrl: String)? {
        guard let url = URL(string: rawUrl), let hostRaw = url.host else {
            return nil
        }
        let host = hostRaw.lowercased().replacingOccurrences(of: "^www\\.", with: "", options: .regularExpression)
        if host == "youtu.be" {
            let id = url.path.trimmingCharacters(in: CharacterSet(charactersIn: "/")).components(separatedBy: "/").first ?? ""
            if id.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil {
                return (id, "")
            }
        }
        if host == "youtube.com" || host == "m.youtube.com" {
            if let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
               let v = comps.queryItems?.first(where: { $0.name == "v" })?.value,
               v.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil {
                return (v, "")
            }
            if let match = url.path.range(of: "^/live/([A-Za-z0-9_-]{11})", options: .regularExpression) {
                let id = String(url.path[match]).replacingOccurrences(of: "/live/", with: "")
                return (id, "")
            }
            if url.path.range(of: "^/@[^/]+/live/?$", options: .regularExpression) != nil ||
                url.path.range(of: "^/channel/[^/]+/live/?$", options: .regularExpression) != nil {
                return ("", rawUrl)
            }
        }
        return nil
    }

    private static func randomToken() -> String {
        var bytes = [UInt8](repeating: 0, count: 12)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return bytes.map { String(format: "%02x", $0) }.joined()
    }

    private static func encodeQuery(_ value: String) -> String {
        var allowed = CharacterSet.urlQueryAllowed
        allowed.remove(charactersIn: "&=?+#")
        return value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    }

    private func rememberTokenLocked(_ token: String, config: RelayConfig) {
        relayTokens[token] = config
        relayOrder.append(token)
        while relayOrder.count > 8 {
            let old = relayOrder.removeFirst()
            relayTokens.removeValue(forKey: old)
        }
    }

    private func handleLocalAction(_ message: [String: Any], completion: @escaping ([String: Any]) -> Void) {
        guard let action = message["action"] as? String else {
            completion(["ok": false, "error": "Missing action"])
            return
        }
        switch action {
        case "state":
            getPlaybackState(completion: completion)
        case "status":
            checkTvStatus(completion: completion)
        case "launch":
            launchTelkaApp { ok, info in
                completion(["ok": ok, "error": ok ? "" : info])
            }
        case "stop":
            enqueueStop(completion: completion)
        case "cast":
            enqueueCast(payload: message, completion: completion)
        default:
            completion(["ok": false, "error": "Unknown action"])
        }
    }

    func enqueueCast(payload: [String: Any], completion: @escaping ([String: Any]) -> Void) {
        guard let rawUrl = (payload["url"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
              rawUrl.lowercased().hasPrefix("http://") || rawUrl.lowercased().hasPrefix("https://") else {
            completion(["ok": false, "error": "Invalid stream URL"])
            return
        }

        let referer = (payload["referer"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let rawTitle = (payload["title"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let hostTitle = URL(string: rawUrl)?.host?.replacingOccurrences(of: "^www\\.", with: "", options: .regularExpression) ?? "Safari Stream"
        let title = rawTitle.isEmpty ? hostTitle : rawTitle
        let yt = Self.parseYoutubeUrl(rawUrl)
        let relayRequested = (payload["relay"] as? Bool) ?? false
        let useRelay = (yt == nil) && relayRequested
        var engine = ((payload["engine"] as? String) ?? "auto").lowercased()
        if yt != nil {
            engine = "auto"
        } else if engine == "auto" {
            if rawUrl.lowercased().contains(".mpd") {
                engine = "dash"
            } else if useRelay && rawUrl.lowercased().contains(".m3u8") {
                engine = "hls"
            }
        }

        let lanIp = Self.localLanIp()
        let lanBase = "http://\(lanIp):\(telkaBridgePort)"

        queue.async {
            do {
                try self.ensureListeningLocked()
            } catch {
                completion(["ok": false, "error": "Port \(telkaBridgePort) busy: \(error.localizedDescription)"])
                return
            }

            var playbackUrl = rawUrl
            var customHeaders = ""
            if useRelay {
                let token = Self.randomToken()
                var origin = ""
                if let refUrl = URL(string: referer), let scheme = refUrl.scheme, let host = refUrl.host {
                    origin = "\(scheme)://\(host)"
                    if let port = refUrl.port {
                        origin += ":\(port)"
                    }
                }
                self.rememberTokenLocked(token, config: RelayConfig(referer: referer, origin: origin, userAgent: telkaDesktopUA))
                playbackUrl = "\(lanBase)/proxy?token=\(Self.encodeQuery(token))&url=\(Self.encodeQuery(rawUrl))"
            } else if !referer.isEmpty {
                customHeaders = "Referer: \(referer)\r\nUser-Agent: \(telkaDesktopUA)"
            }

            self.castId += 1
            let nowMs = Int(Date().timeIntervalSince1970 * 1000)
            self.currentCommand = [
                "id": self.castId,
                "action": "play",
                "url": playbackUrl,
                "originalUrl": rawUrl,
                "title": title,
                "engine": engine,
                "relay": useRelay,
                "referer": referer,
                "customHeaders": customHeaders,
                "youtubeVideoId": yt?.videoId ?? "",
                "youtubeLivePageUrl": yt?.livePageUrl ?? "",
                "createdAt": nowMs
            ]
            self.currentCommandIsRelayed = useRelay
            self.currentCommandCreatedAt = Date().timeIntervalSince1970
            self.lastProxyAt = 0
            self.scheduleIdleShutdownLocked(seconds: useRelay ? 120 : 60)

            let tvRecentlyPolled = (Date().timeIntervalSince1970 - self.tvLastSeenAt) < 7
            if tvRecentlyPolled {
                completion(["ok": true, "title": title, "launched": false, "lanBase": lanBase])
            } else {
                self.launchTelkaApp { launched, _ in
                    completion(["ok": true, "title": title, "launched": launched, "lanBase": lanBase])
                }
            }
        }
    }

    func enqueueStop(completion: @escaping ([String: Any]) -> Void) {
        queue.async {
            self.castId += 1
            self.currentCommand = [
                "id": self.castId,
                "action": "stop",
                "createdAt": Int(Date().timeIntervalSince1970 * 1000)
            ]
            self.currentCommandIsRelayed = false
            self.currentCommandCreatedAt = Date().timeIntervalSince1970
            self.lastProxyAt = 0
            self.scheduleIdleShutdownLocked(seconds: 15)
            completion(["ok": true])
        }
    }

    func getPlaybackState(completion: @escaping ([String: Any]) -> Void) {
        queue.async {
            guard let cmd = self.currentCommand,
                  (cmd["action"] as? String) == "play" else {
                completion(["ok": true, "active": false])
                return
            }
            let now = Date().timeIntervalSince1970
            let isActive: Bool
            if self.currentCommandIsRelayed {
                isActive = (now - self.currentCommandCreatedAt) < 20 || (now - self.lastProxyAt) < 20
            } else {
                isActive = (now - self.currentCommandCreatedAt) < 55
            }
            if !isActive {
                completion(["ok": true, "active": false])
                return
            }
            completion([
                "ok": true,
                "active": true,
                "title": (cmd["title"] as? String) ?? "Stream",
                "originalUrl": (cmd["originalUrl"] as? String) ?? "",
                "referer": (cmd["referer"] as? String) ?? "",
                "relay": self.currentCommandIsRelayed,
                "engine": (cmd["engine"] as? String) ?? "auto"
            ])
        }
    }

    func checkTvStatus(completion: @escaping ([String: Any]) -> Void) {
        guard let url = URL(string: "http://\(telkaTvIp):\(telkaTvRestPort)/api/v2/applications/\(telkaAppId)") else {
            completion(["ok": false, "tvReachable": false, "tvRunning": false])
            return
        }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 2.5)
        req.httpMethod = "GET"
        urlSession.dataTask(with: req) { data, response, _ in
            guard let http = response as? HTTPURLResponse, http.statusCode >= 200, http.statusCode < 300,
                  let data = data,
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                completion(["ok": true, "tvReachable": false, "tvRunning": false])
                return
            }
            let running = (json["running"] as? Bool) ?? false
            let visible = (json["visible"] as? Bool) ?? false
            completion(["ok": true, "tvReachable": true, "tvRunning": running && visible])
        }.resume()
    }

    func launchTelkaApp(completion: @escaping (Bool, String) -> Void) {
        guard let url = URL(string: "http://\(telkaTvIp):\(telkaTvRestPort)/api/v2/applications/\(telkaAppId)") else {
            completion(false, "Invalid TV URL")
            return
        }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 4.0)
        req.httpMethod = "POST"
        urlSession.dataTask(with: req) { _, response, error in
            if let error = error {
                completion(false, error.localizedDescription)
                return
            }
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            completion(code >= 200 && code < 300, "HTTP \(code)")
        }.resume()
    }

    private func handleConnection(_ connection: NWConnection) {
        connection.start(queue: queue)
        receiveHttpRequest(on: connection, buffer: Data())
    }

    private func receiveHttpRequest(on connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            guard let self = self else { return }
            var acc = buffer
            if let data = data {
                acc.append(data)
            }
            if let sep = acc.range(of: Data("\r\n\r\n".utf8)) {
                let headerData = acc[..<sep.lowerBound]
                let headerStr = String(data: headerData, encoding: .utf8) ?? ""
                let bodyStart = sep.upperBound
                var contentLength = 0
                for line in headerStr.components(separatedBy: "\r\n").dropFirst() {
                    if let colon = line.firstIndex(of: ":") {
                        let k = line[..<colon].trimmingCharacters(in: .whitespaces).lowercased()
                        if k == "content-length" {
                            contentLength = Int(line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)) ?? 0
                        }
                    }
                }
                let bodyData = acc[bodyStart...]
                if bodyData.count >= contentLength {
                    self.dispatchHttpRequest(headerStr, body: Data(bodyData.prefix(contentLength)), on: connection)
                    return
                }
            }
            if isComplete || error != nil || acc.count > 131072 {
                connection.cancel()
                return
            }
            self.receiveHttpRequest(on: connection, buffer: acc)
        }
    }

    private func dispatchHttpRequest(_ headerStr: String, body: Data, on connection: NWConnection) {
        let lines = headerStr.components(separatedBy: "\r\n")
        guard let first = lines.first else {
            connection.cancel()
            return
        }
        let parts = first.components(separatedBy: " ")
        guard parts.count >= 2 else {
            connection.cancel()
            return
        }
        let method = parts[0].uppercased()
        let rawTarget = parts[1]

        var headers: [String: String] = [:]
        for line in lines.dropFirst() {
            if let colon = line.firstIndex(of: ":") {
                let k = line[..<colon].trimmingCharacters(in: .whitespaces).lowercased()
                let v = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
                headers[k] = v
            }
        }

        if method == "OPTIONS" {
            sendResponse(connection: connection, status: "204 No Content", headers: [
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type, Range"
            ], body: Data())
            return
        }

        guard let comps = URLComponents(string: "http://localhost\(rawTarget)") else {
            sendText(connection: connection, status: "400 Bad Request", text: "Bad request")
            return
        }

        if method == "GET" && comps.path == "/api/ping" {
            sendJson(connection: connection, object: ["ok": true])
            return
        }

        if method == "POST" && comps.path == "/api/local" {
            guard let json = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any] else {
                sendJson(connection: connection, object: ["ok": false, "error": "Invalid JSON"])
                return
            }
            handleLocalAction(json) { [weak self] result in
                self?.queue.async {
                    self?.sendJson(connection: connection, object: result)
                }
            }
            return
        }

        if method == "GET" && comps.path == "/api/tv/poll" {
            let since = Int(comps.queryItems?.first(where: { $0.name == "since" })?.value ?? "0") ?? 0
            let boot = comps.queryItems?.first(where: { $0.name == "boot" })?.value == "1"
            let now = Date().timeIntervalSince1970
            tvLastSeenAt = now

            let isFresh = (now - currentCommandCreatedAt) < 90
            var respObj: [String: Any] = ["ok": true, "id": castId, "command": NSNull()]
            if let cmd = currentCommand, let cmdId = cmd["id"] as? Int, cmdId > since {
                let isPlay = (cmd["action"] as? String) == "play"
                if !boot || (isPlay && isFresh) {
                    respObj["command"] = cmd
                    if !currentCommandIsRelayed {
                        scheduleIdleShutdownLocked(seconds: 12)
                    } else {
                        lastProxyAt = Date().timeIntervalSince1970
            scheduleIdleShutdownLocked(seconds: 90)
                    }
                }
            }
            sendJson(connection: connection, object: respObj)
            return
        }

        if method == "GET" && comps.path == "/proxy" {
            let token = comps.queryItems?.first(where: { $0.name == "token" })?.value ?? ""
            let targetUrlStr = comps.queryItems?.first(where: { $0.name == "url" })?.value ?? ""
            guard let cfg = relayTokens[token], let targetUrl = URL(string: targetUrlStr),
                  targetUrl.scheme == "http" || targetUrl.scheme == "https" else {
                sendText(connection: connection, status: "403 Forbidden", text: "Invalid relay token")
                return
            }

            lastProxyAt = Date().timeIntervalSince1970
            scheduleIdleShutdownLocked(seconds: 90)
            var req = URLRequest(url: targetUrl, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
            req.httpMethod = "GET"
            req.setValue(cfg.userAgent, forHTTPHeaderField: "User-Agent")
            req.setValue("*/*", forHTTPHeaderField: "Accept")
            if !cfg.referer.isEmpty {
                req.setValue(cfg.referer, forHTTPHeaderField: "Referer")
            }
            if !cfg.origin.isEmpty {
                req.setValue(cfg.origin, forHTTPHeaderField: "Origin")
            }
            if let range = headers["range"] {
                req.setValue(range, forHTTPHeaderField: "Range")
            }

            let lanBase = "http://\(Self.localLanIp()):\(telkaBridgePort)"
            urlSession.dataTask(with: req) { [weak self] data, response, error in
                guard let self = self else { return }
                self.queue.async {
                    if let error = error {
                        self.sendText(connection: connection, status: "502 Bad Gateway", text: "Relay error: \(error.localizedDescription)")
                        return
                    }
                    guard let http = response as? HTTPURLResponse, let data = data else {
                        self.sendText(connection: connection, status: "502 Bad Gateway", text: "Empty upstream response")
                        return
                    }
                    let finalUrl = http.url ?? targetUrl
                    let ct = (http.value(forHTTPHeaderField: "Content-Type") ?? "").lowercased()
                    let isHls = finalUrl.pathExtension.lowercased() == "m3u8" || ct.contains("mpegurl")

                    if isHls && (200..<300).contains(http.statusCode), let text = String(data: data, encoding: .utf8) {
                        let rewritten = Self.rewriteHlsPlaylist(text, baseUrl: finalUrl, lanBase: lanBase, token: token)
                        self.sendResponse(connection: connection, status: "200 OK", headers: [
                            "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
                            "Cache-Control": "no-store",
                            "Access-Control-Allow-Origin": "*"
                        ], body: Data(rewritten.utf8))
                        return
                    }

                    var outHeaders: [String: String] = [
                        "Access-Control-Allow-Origin": "*",
                        "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
                        "Cache-Control": "no-store"
                    ]
                    if let contentType = http.value(forHTTPHeaderField: "Content-Type") {
                        outHeaders["Content-Type"] = contentType
                    }
                    if let contentRange = http.value(forHTTPHeaderField: "Content-Range") {
                        outHeaders["Content-Range"] = contentRange
                    }
                    if let acceptRanges = http.value(forHTTPHeaderField: "Accept-Ranges") {
                        outHeaders["Accept-Ranges"] = acceptRanges
                    }
                    let statusText = "\(http.statusCode) \(HTTPURLResponse.localizedString(forStatusCode: http.statusCode))"
                    self.sendResponse(connection: connection, status: statusText, headers: outHeaders, body: data)
                }
            }.resume()
            return
        }

        sendText(connection: connection, status: "404 Not Found", text: "Not found")
    }

    private static func rewriteHlsPlaylist(_ text: String, baseUrl: URL, lanBase: String, token: String) -> String {
        let prefix = "\(lanBase)/proxy?token=\(encodeQuery(token))&url="
        func toProxy(_ raw: String) -> String {
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            guard let resolved = URL(string: trimmed, relativeTo: baseUrl)?.absoluteURL else {
                return raw
            }
            return prefix + encodeQuery(resolved.absoluteString)
        }

        let uriRegex = try? NSRegularExpression(pattern: "URI=\"([^\"]+)\"", options: [])
        return text.components(separatedBy: .newlines).map { line in
            let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty {
                return line
            }
            if trimmed.hasPrefix("#") {
                guard let regex = uriRegex else { return line }
                let ns = line as NSString
                let matches = regex.matches(in: line, range: NSRange(location: 0, length: ns.length))
                if matches.isEmpty { return line }
                var mutable = line
                for m in matches.reversed() {
                    if m.numberOfRanges >= 2,
                       let fullRange = Range(m.range, in: mutable),
                       let uriRange = Range(m.range(at: 1), in: mutable) {
                        let uri = String(mutable[uriRange])
                        mutable.replaceSubrange(fullRange, with: "URI=\"\(toProxy(uri))\"")
                    }
                }
                return mutable
            }
            return toProxy(trimmed)
        }.joined(separator: "\n")
    }

    private func sendJson(connection: NWConnection, object: [String: Any]) {
        let data = (try? JSONSerialization.data(withJSONObject: object)) ?? Data("{}".utf8)
        sendResponse(connection: connection, status: "200 OK", headers: [
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*"
        ], body: data)
    }

    private func sendText(connection: NWConnection, status: String, text: String) {
        sendResponse(connection: connection, status: status, headers: [
            "Content-Type": "text/plain; charset=utf-8",
            "Access-Control-Allow-Origin": "*"
        ], body: Data(text.utf8))
    }

    private func sendResponse(connection: NWConnection, status: String, headers: [String: String], body: Data) {
        var head = "HTTP/1.1 \(status)\r\n"
        var merged = headers
        merged["Content-Length"] = "\(body.count)"
        merged["Connection"] = "close"
        for (k, v) in merged {
            head += "\(k): \(v)\r\n"
        }
        head += "\r\n"
        var packet = Data(head.utf8)
        packet.append(body)
        connection.send(content: packet, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }
}
