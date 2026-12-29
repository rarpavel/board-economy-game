import Capacitor
import UIKit
import WebKit

/// What the page gets from the phone (ADR 0011): shell.js talks to this class.
///
/// - The page's storages are kept here too and put back before each page starts. So the guest survives iOS clearing the
///   web view's data, and is the same player when an old app opens the site's client (net/bundle.ts, `openSiteClient`).
/// - Haptics for `navigator.vibrate`, which WebKit does not have, and the screen kept on for `navigator.wakeLock`.
/// - Links to the game open in the page.
/// - «Тема» of the game (settings/theme.ts) holds for the window too: its empty background, the clock, the keyboard and
///   what the page hears as `prefers-color-scheme`. Only the launch screen is the system's: iOS draws it before the app.
@MainActor
final class Shell: NSObject, WKScriptMessageHandler {
    private static let handler = "rollisle"
    private static let savedKey = "rollisle.localStorage"
    /// The first line of shell.js, by which its script is found among Capacitor's own.
    private static let marker = "// rollisle-shell"

    private weak var webView: WKWebView?
    private weak var controller: UIViewController?
    private let app: URL
    private let site: URL
    private let source: String
    private var saved: Saved?

    /// What the two storages hold. `session` lives as long as the app runs, as in a browser's tab.
    private struct Saved: Encodable {
        var local: [String: String]
        var session: [String: String]
    }

    private struct Options: Encodable {
        let origins: [String]
        let haptics: Bool
        let saved: Saved?
    }

    init(webView: WKWebView, app: URL, controller: UIViewController) {
        guard let address = Bundle.main.object(forInfoDictionaryKey: "RollisleSite") as? String,
            let site = URL(string: address),
            let file = Bundle.main.url(forResource: "shell", withExtension: "js", subdirectory: "shell"),
            let source = try? String(contentsOf: file, encoding: .utf8)
        else { fatalError("RollisleSite or shell.js is missing from the app") }
        self.webView = webView
        self.controller = controller
        self.app = app
        self.site = site
        self.source = source
        if let local = UserDefaults.standard.dictionary(forKey: Self.savedKey) as? [String: String] {
            saved = Saved(local: local, session: [:])
        }
        super.init()
        // It has a light and a dark value and follows the style set below.
        let background = UIColor(named: "LaunchBackground")
        webView.backgroundColor = background
        webView.scrollView.backgroundColor = background
        setTheme(saved?.local["rl.theme"])
        webView.configuration.userContentController.add(self, name: Self.handler)
        installScript()
        for name in [Notification.Name.capacitorOpenURL, .capacitorOpenUniversalLink] {
            NotificationCenter.default.addObserver(self, selector: #selector(openLink), name: name, object: nil)
        }
    }

    // MARK: - Messages of shell.js

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, isOurs(message.frameInfo.securityOrigin),
            let body = message.body as? [String: Any], let op = body["op"] as? String
        else { return }
        switch op {
        case "haptic":
            if let ms = body["ms"] as? Int { haptic(ms: ms) }
        case "awake":
            UIApplication.shared.isIdleTimerDisabled = body["on"] as? Bool ?? false
        case "theme":
            setTheme(body["choice"] as? String)
        default:
            store(op, body)
        }
    }

    private func isOurs(_ origin: WKSecurityOrigin) -> Bool {
        // WebKit gives 0 for a scheme's default port.
        [app, site].contains {
            $0.scheme == origin.protocol && $0.host == origin.host && ($0.port ?? 0) == origin.port
        }
    }

    // MARK: - Theme

    /// Light until the player chooses, also on a phone in the dark theme.
    private func setTheme(_ choice: String?) {
        let style: UIUserInterfaceStyle =
            switch choice {
            case "dark": .dark
            case "system": .unspecified
            default: .light
            }
        controller?.overrideUserInterfaceStyle = style
        themeWindow()
    }

    /// The clock is drawn by the style of the whole window, which SwiftUI owns; it is there once the page appears.
    func themeWindow() {
        guard let controller else { return }
        controller.view.window?.overrideUserInterfaceStyle = controller.overrideUserInterfaceStyle
        controller.setNeedsStatusBarAppearanceUpdate()
    }

    // MARK: - Storages

    private func store(_ op: String, _ body: [String: Any]) {
        var now = saved ?? Saved(local: [:], session: [:])
        if op == "all" {
            now.local = body["local"] as? [String: String] ?? [:]
            now.session = body["session"] as? [String: String] ?? [:]
        } else {
            let area = body["area"] as? String == "session" ? \Saved.session : \Saved.local
            switch op {
            case "set":
                guard let key = body["key"] as? String, let value = body["value"] as? String else { return }
                now[keyPath: area][key] = value
            case "remove":
                guard let key = body["key"] as? String else { return }
                now[keyPath: area][key] = nil
            case "clear":
                now[keyPath: area] = [:]
            default:
                return
            }
        }
        saved = now
        UserDefaults.standard.set(now.local, forKey: Self.savedKey)
        installScript()
    }

    /// The next page starts with what is kept now. WebKit cannot take one script out, so all are put back in order.
    private func installScript() {
        guard let controller = webView?.configuration.userContentController else { return }
        let origins = [app, site].map { url in
            "\(url.scheme ?? "")://\(url.host ?? "")" + (url.port.map { ":\($0)" } ?? "")
        }
        let options = Options(
            origins: origins, haptics: UIDevice.current.userInterfaceIdiom == .phone, saved: saved)
        guard let json = try? JSONEncoder().encode(options) else { return }
        let others = controller.userScripts.filter { !$0.source.hasPrefix(Self.marker) }
        controller.removeAllUserScripts()
        controller.addUserScript(
            WKUserScript(
                source: source.replacingOccurrences(of: "__OPTIONS__", with: String(decoding: json, as: UTF8.self)),
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        others.forEach(controller.addUserScript)
    }

    // MARK: - Haptics

    /// The client buzzes for 5 ms on a cell and 10 ms on a confirmation; longer ones and patterns mark an event.
    private func haptic(ms: Int) {
        switch ms {
        case ...0: break
        case ...5: UISelectionFeedbackGenerator().selectionChanged()
        case ...10: UIImpactFeedbackGenerator(style: .light).impactOccurred()
        case ...20: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        default: UINotificationFeedbackGenerator().notificationOccurred(.success)
        }
    }

    // MARK: - Links

    /// `com.ralevio.rollisle://open/r/CODE`, or the site's own address once the site names this app.
    @objc private func openLink(_ notification: Notification) {
        guard let url = (notification.object as? [String: Any])?["url"] as? URL,
            url.host == "open" || (url.scheme == site.scheme && url.host == site.host),
            let link = URLComponents(url: url, resolvingAgainstBaseURL: false),
            ["/r/", "/c/", "/f/", "/league"].contains(where: link.path.hasPrefix),
            let webView
        else { return }
        // An old app that has moved to the site's client stays on it: its own could not join the room.
        let onSite = webView.url?.host == site.host && webView.url?.scheme == site.scheme
        var target = URLComponents()
        let base = onSite ? site : app
        target.scheme = base.scheme
        target.host = base.host
        target.port = base.port
        target.percentEncodedPath = link.percentEncodedPath
        target.percentEncodedQuery = link.percentEncodedQuery
        if let address = target.url { webView.load(URLRequest(url: address)) }
    }
}
