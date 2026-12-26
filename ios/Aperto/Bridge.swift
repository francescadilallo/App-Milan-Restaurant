import CoreLocation
import UIKit
import WebKit

/// Le richieste che la pagina fa al telefono (vedi bridge.js).
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var presenter: UIViewController?
    var onStatusBar: (Bool) -> Void = { _ in }
    private let locator = Locator()
    private let tap = UIImpactFeedbackGenerator(style: .light)

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let type = body["type"] as? String else {
            return replyHandler(nil, "richiesta non valida")
        }
        switch type {
        case "location":
            locator.find { location in
                guard let location else { return replyHandler(nil, "posizione non disponibile") }
                replyHandler(["latitude": location.coordinate.latitude, "longitude": location.coordinate.longitude,
                              "accuracy": location.horizontalAccuracy], nil)
            }
        case "share":
            share(body)
            replyHandler(nil, nil)
        case "statusBar":
            onStatusBar(body["light"] as? Bool ?? false)
            replyHandler(nil, nil)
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

/// Una posizione alla volta, solo mentre si usa l'app.
final class Locator: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var waiting: [(CLLocation?) -> Void] = []

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
    }

    func find(_ done: @escaping (CLLocation?) -> Void) {
        waiting.append(done)
        ask()
    }

    private func ask() {
        guard !waiting.isEmpty else { return }
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways: manager.requestLocation()
        default: finish(nil)
        }
    }

    private func finish(_ location: CLLocation?) {
        let done = waiting
        waiting = []
        done.forEach { $0(location) }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus != .notDetermined { ask() }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) { finish(locations.last) }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { finish(manager.location) }
}
