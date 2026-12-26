import UIKit
import WidgetKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let web = WebViewController()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        #if DEBUG
        window.rootViewController = Automation.widgetPreview ?? web
        #else
        window.rootViewController = web
        #endif
        window.makeKeyAndVisible()
        self.window = window
        open(options.urlContexts)
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) { open(contexts) }

    private func open(_ contexts: Set<UIOpenURLContext>) {
        if let place = contexts.first.flatMap({ PlaceLink.fragment($0.url) }) { web.open(place: place) }
    }

    /// Chi ha appena dato il permesso per la posizione trova il widget già aggiornato.
    func sceneDidEnterBackground(_ scene: UIScene) { WidgetCenter.shared.reloadAllTimelines() }
}
