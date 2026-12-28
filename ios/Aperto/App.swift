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
        options.userActivities.forEach(open)
        open(options.shortcutItem)
        #if DEBUG
        open(Automation.link)
        if let tab = Automation.shortcut { web.open(tab: tab) }
        #endif
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) { open(contexts) }

    private func open(_ contexts: Set<UIOpenURLContext>) {
        open(contexts.first?.url)
    }

    private func open(_ url: URL?) {
        if let place = url.flatMap(PlaceLink.fragment) { web.open(place: place) }
    }

    /// Un preferito toccato nella ricerca dell'iPhone.
    func scene(_ scene: UIScene, continue activity: NSUserActivity) { open(activity) }

    private func open(_ activity: NSUserActivity) {
        if let place = Spotlight.place(activity).flatMap(PlaceLink.fragment(place:)) { web.open(place: place) }
    }

    /// Una scorciatoia dell'icona (UIApplicationShortcutItems in project.yml): il tipo è il nome della scheda.
    func windowScene(_ windowScene: UIWindowScene, performActionFor item: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        open(item)
        completionHandler(true)
    }

    private func open(_ item: UIApplicationShortcutItem?) {
        if let item { web.open(tab: item.type) }
    }

    /// Chi ha appena dato il permesso per la posizione trova il widget già aggiornato.
    func sceneDidEnterBackground(_ scene: UIScene) { WidgetCenter.shared.reloadAllTimelines() }
}
