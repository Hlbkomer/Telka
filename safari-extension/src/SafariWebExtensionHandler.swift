import Cocoa
import Foundation
import SafariServices

private let localBridgeBase = "http://127.0.0.1:8090"

class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {

    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 6
        config.timeoutIntervalForResource = 10
        return URLSession(configuration: config)
    }()

    func beginRequest(with context: NSExtensionContext) {
        let request = context.inputItems.first as? NSExtensionItem
        let rawMessage: Any?
        if #available(macOS 11.0, *) {
            rawMessage = request?.userInfo?[SFExtensionMessageKey]
        } else {
            rawMessage = request?.userInfo?["message"]
        }

        guard let message = rawMessage as? [String: Any],
              let action = message["action"] as? String else {
            reply(["ok": false, "error": "Missing action"], context: context)
            return
        }

        if action == "state" {
            pingHost { [weak self] alive in
                guard let self = self else { return }
                if !alive {
                    self.reply(["ok": true, "active": false], context: context)
                    return
                }
                self.forwardToHost(message: message) { result in
                    self.reply(result, context: context)
                }
            }
            return
        }

        ensureHostRunning { [weak self] ready in
            guard let self = self else { return }
            if !ready {
                self.reply(["ok": false, "error": "Could not wake Telka Cast helper"], context: context)
                return
            }
            self.forwardToHost(message: message) { result in
                self.reply(result, context: context)
            }
        }
    }

    private func pingHost(completion: @escaping (Bool) -> Void) {
        guard let url = URL(string: "\(localBridgeBase)/api/ping") else {
            completion(false)
            return
        }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 0.6)
        req.httpMethod = "GET"
        session.dataTask(with: req) { _, response, _ in
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            completion(code == 200)
        }.resume()
    }

    private func ensureHostRunning(completion: @escaping (Bool) -> Void) {
        pingHost { [weak self] alive in
            guard let self = self else { return }
            if alive {
                completion(true)
                return
            }
            if let wakeUrl = URL(string: "telka-cast://wake") {
                let config = NSWorkspace.OpenConfiguration()
                config.activates = false
                config.hides = true
                NSWorkspace.shared.open(wakeUrl, configuration: config) { _, _ in
                    self.waitForHost(attemptsLeft: 18, completion: completion)
                }
            } else {
                completion(false)
            }
        }
    }

    private func waitForHost(attemptsLeft: Int, completion: @escaping (Bool) -> Void) {
        pingHost { [weak self] alive in
            guard let self = self else { return }
            if alive {
                completion(true)
                return
            }
            if attemptsLeft <= 0 {
                completion(false)
                return
            }
            DispatchQueue.global().asyncAfter(deadline: .now() + 0.15) {
                self.waitForHost(attemptsLeft: attemptsLeft - 1, completion: completion)
            }
        }
    }

    private func forwardToHost(message: [String: Any], completion: @escaping ([String: Any]) -> Void) {
        guard let url = URL(string: "\(localBridgeBase)/api/local"),
              let body = try? JSONSerialization.data(withJSONObject: message) else {
            completion(["ok": false, "error": "Invalid request"])
            return
        }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = body
        session.dataTask(with: req) { data, _, error in
            if let error = error {
                completion(["ok": false, "error": error.localizedDescription])
                return
            }
            guard let data = data,
                  let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                completion(["ok": false, "error": "Invalid bridge response"])
                return
            }
            completion(json)
        }.resume()
    }

    private func reply(_ payload: [String: Any], context: NSExtensionContext) {
        let response = NSExtensionItem()
        if #available(macOS 11.0, *) {
            response.userInfo = [SFExtensionMessageKey: payload]
        } else {
            response.userInfo = ["message": payload]
        }
        context.completeRequest(returningItems: [response], completionHandler: nil)
    }
}
