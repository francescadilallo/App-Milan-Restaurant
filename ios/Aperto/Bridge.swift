import UIKit
import WebKit

/// Le richieste che la pagina fa al telefono (vedi bridge.js).
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var presenter: UIViewController?
    var onStatusBar: (Bool) -> Void = { _ in }
    var onTabs: ([String: Any]) -> Bool = { _ in false }
    private let quick = Locator(.quick), precise = Locator(.precise)
    private let tap = UIImpactFeedbackGenerator(style: .light)

    override init() {
        super.init()
        quick.warmUp() // mentre la pagina si apre, l'iPhone cerca già
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let type = body["type"] as? String else {
            return replyHandler(nil, "richiesta non valida")
        }
        switch type {
        case "location":
            let locator = body["precise"] as? Bool == true ? precise : quick
            locator.find { [locator] location in
                guard let location else { return replyHandler(nil, locator.isDenied ? "permesso negato" : "posizione non disponibile") }
                LastSpot.save(location.coordinate)
                NearbyAnswer.prepare(around: location.coordinate)
                replyHandler(["latitude": location.coordinate.latitude, "longitude": location.coordinate.longitude,
                              "accuracy": location.horizontalAccuracy, "age": max(0, -location.timestamp.timeIntervalSinceNow)], nil)
            }
        case "favorites":
            Spotlight.save((body["places"] as? [[String: Any]] ?? []).compactMap(Spotlight.Favorite.init))
            replyHandler(nil, nil)
        case "share":
            share(body)
            replyHandler(nil, nil)
        case "statusBar":
            onStatusBar(body["light"] as? Bool ?? false)
            replyHandler(nil, nil)
        case "tabs":
            if onTabs(body) { replyHandler(TabBar.height, nil) } else { replyHandler(nil, "barra non disponibile") }
        case "tap":
            tap.impactOccurred()
            replyHandler(nil, nil)
        case "settings":
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            replyHandler(nil, nil)
        default:
            replyHandler(nil, "richiesta sconosciuta")
        }
    }

    private func share(_ body: [String: Any]) {
        guard let presenter, presenter.presentedViewController == nil else { return }
        let link = (body["url"] as? String).flatMap { URL(string: $0) }
        let items = ([body["text"] as? String, link] as [Any?]).compactMap { $0 }
        presenter.present(UIActivityViewController(activityItems: items, applicationActivities: nil), animated: true)
    }
}
