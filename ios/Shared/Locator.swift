import CoreLocation

/// Una posizione alla volta, solo quando serve.
final class Locator: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private let isWidget: Bool
    private var waiting: [(CLLocation?) -> Void] = []

    init(isWidget: Bool = false) {
        self.isWidget = isWidget
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = isWidget ? kCLLocationAccuracyHundredMeters : kCLLocationAccuracyNearestTenMeters
    }

    var isDenied: Bool { [.denied, .restricted].contains(manager.authorizationStatus) }

    func find(_ done: @escaping (CLLocation?) -> Void) {
        waiting.append(done)
        ask()
    }

    private func ask() {
        guard !waiting.isEmpty else { return }
        // un widget non può chiedere il permesso: vale quello dato all'app
        if isWidget && !manager.isAuthorizedForWidgetUpdates { return finish(nil) }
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
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        #if DEBUG
        print("APERTO_POSIZIONE \(error)") // per le prove automatiche
        #endif
        finish(manager.location)
    }
}
