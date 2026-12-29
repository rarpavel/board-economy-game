import Capacitor
import SwiftUI

@main
struct RollisleApp: App {
    var body: some Scene {
        WindowGroup {
            GameView()
                .ignoresSafeArea()
                // Both hand the address to Capacitor, which keeps it until the page can be loaded (Shell.swift).
                .onOpenURL { SceneDelegateProxy.shared.handle(openURL: $0) }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) {
                    SceneDelegateProxy.shared.handle(userActivity: $0)
                }
        }
    }
}

private struct GameView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> GameViewController { GameViewController() }
    func updateUIViewController(_ controller: GameViewController, context: Context) {}
}

/// Capacitor's window with the client that lies inside the app, and the shell around it.
final class GameViewController: CAPBridgeViewController {
    private var shell: Shell?

    override func capacitorDidLoad() {
        guard let webView, let app = bridge?.config.localURL else { return }
        shell = Shell(webView: webView, app: app, controller: self)
    }

    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        shell?.themeWindow()
    }
}
