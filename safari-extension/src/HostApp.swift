import Cocoa
import SafariServices

private let extensionBundleId = "com.telka.cast.Extension"

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow?
    private var statusLabel: NSTextField?
    private var launchedViaUrlScheme = false
    private var windowPendingWorkItem: DispatchWorkItem?

    func applicationWillFinishLaunching(_ notification: Notification) {
        CastBridgeServer.shared.onIdleShutdown = { [weak self] in
            if self?.window == nil || self?.window?.isVisible == false {
                NSApp.terminate(nil)
            }
        }
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        if urls.contains(where: { $0.scheme?.lowercased() == "telka-cast" }) {
            launchedViaUrlScheme = true
            windowPendingWorkItem?.cancel()
            windowPendingWorkItem = nil
            NSApp.setActivationPolicy(.accessory)
            CastBridgeServer.shared.start(idleSeconds: 60)
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        if launchedViaUrlScheme {
            NSApp.setActivationPolicy(.accessory)
            CastBridgeServer.shared.start(idleSeconds: 60)
            return
        }

        // Wait briefly in case macOS delivers the telka-cast:// URL event right after launch.
        let work = DispatchWorkItem { [weak self] in
            guard let self = self, !self.launchedViaUrlScheme else { return }
            self.showSetupWindow()
        }
        windowPendingWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.18, execute: work)
    }

    private func showSetupWindow() {
        NSApp.setActivationPolicy(.regular)
        let frame = NSRect(x: 0, y: 0, width: 420, height: 220)
        let win = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        win.title = "Telka Cast"
        win.center()

        let content = NSView(frame: frame)
        win.contentView = content

        let title = NSTextField(labelWithString: "Telka Cast for Safari")
        title.font = NSFont.systemFont(ofSize: 20, weight: .bold)
        title.frame = NSRect(x: 24, y: 158, width: 372, height: 28)
        content.addSubview(title)

        let label = NSTextField(wrappingLabelWithString: "Checking Safari extension status...")
        label.font = NSFont.systemFont(ofSize: 13)
        label.textColor = .secondaryLabelColor
        label.frame = NSRect(x: 24, y: 82, width: 372, height: 66)
        content.addSubview(label)
        statusLabel = label

        let openBtn = NSButton(title: "Open Safari Extension Settings", target: self, action: #selector(openPreferences))
        openBtn.bezelStyle = .rounded
        openBtn.keyEquivalent = "\r"
        openBtn.frame = NSRect(x: 24, y: 24, width: 240, height: 34)
        content.addSubview(openBtn)

        let quitBtn = NSButton(title: "Quit", target: self, action: #selector(quitApp))
        quitBtn.bezelStyle = .rounded
        quitBtn.frame = NSRect(x: 280, y: 24, width: 116, height: 34)
        content.addSubview(quitBtn)

        window = win
        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        refreshState()
    }

    private func refreshState() {
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionBundleId) { [weak self] state, error in
            DispatchQueue.main.async {
                guard let self = self, let statusLabel = self.statusLabel else { return }
                if let error = error {
                    statusLabel.stringValue = "Could not check Safari extension state: \(error.localizedDescription)"
                    return
                }
                if state?.isEnabled == true {
                    statusLabel.stringValue = "Telka Cast is enabled in Safari. Click the Telka icon in Safari's toolbar on any video page to play it on your TV. You can close this window."
                } else {
                    statusLabel.stringValue = "Enable \"Telka Cast\" in Safari Settings → Extensions, then click the Telka icon in Safari's toolbar on any video page to play it on your TV."
                }
            }
        }
    }

    @objc private func openPreferences() {
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionBundleId) { _ in }
    }

    @objc private func quitApp() {
        NSApp.terminate(nil)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        !launchedViaUrlScheme
    }
}

@main
struct TelkaCastMain {
    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        app.run()
    }
}
