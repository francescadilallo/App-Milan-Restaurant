import CoreLocation

/// Una posizione alla volta, solo quando serve.
final class Locator: NSObject, CLLocationManagerDelegate {
    /// `quick`: la prima abbastanza buona, per mostrare subito i locali. `precise`: per correggere le distanze, con calma.
    enum Mode { case quick, precise, widget }

    private let manager = CLLocationManager()
    private let mode: Mode
    private var waiting: [(CLLocation?) -> Void] = []
    private var best: CLLocation?
    private var search = 0
    private var searching = false

    init(_ mode: Mode) {
        self.mode = mode
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = mode == .precise ? kCLLocationAccuracyNearestTenMeters : kCLLocationAccuracyHundredMeters
    }

    var isDenied: Bool { [.denied, .restricted].contains(manager.authorizationStatus) }

    var isAllowed: Bool { [.authorizedWhenInUse, .authorizedAlways].contains(manager.authorizationStatus) }

    func find(_ done: @escaping (CLLocation?) -> Void) {
        waiting.append(done)
        ask()
    }

    /// Comincia prima che serva, solo se il permesso c'è già.
    func warmUp() {
        if isAllowed { find { _ in } }
    }

    private func ask() {
        guard !waiting.isEmpty else { return }
        // un widget non può chiedere il permesso: vale quello dato all'app
        if mode == .widget && !manager.isAuthorizedForWidgetUpdates { return finish(nil) }
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways: if mode == .widget { manager.requestLocation() } else { start() }
        default: finish(nil)
        }
    }

    /// requestLocation() aspetta la precisione piena, anche 10 secondi: qui si prende la prima posizione che basta.
    private func start() {
        // l'ultima che l'iPhone conosce: la pagina poi la corregge con quella precisa
        if let known = manager.location, isEnough(known, maxAge: mode == .quick ? 600 : 10) { return finish(known) }
        guard !searching else { return }
        searching = true
        best = nil
        search += 1
        let current = search
        manager.startUpdatingLocation()
        // dopo un po' va bene la migliore arrivata; alla fine si smette comunque
        after(mode == .quick ? 1 : 8, current) { [weak self] in if let best = self?.best { self?.finish(best) } }
        after(10, current) { [weak self] in self?.finish(self?.best ?? (self?.mode == .quick ? self?.manager.location : nil)) }
    }

    private func after(_ seconds: Double, _ current: Int, _ action: @escaping () -> Void) {
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
            if let self, self.searching, self.search == current { action() }
        }
    }

    private func isEnough(_ location: CLLocation, maxAge: Double? = nil) -> Bool {
        let age = -location.timestamp.timeIntervalSinceNow
        return location.horizontalAccuracy >= 0 && location.horizontalAccuracy <= (mode == .quick ? 500 : 30) && age < (maxAge ?? (mode == .quick ? 120 : 10))
    }

    private func finish(_ location: CLLocation?) {
        if searching { manager.stopUpdatingLocation() }
        searching = false
        let done = waiting
        waiting = []
        done.forEach { $0(location) }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus != .notDetermined { ask() }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let last = locations.last else { return }
        if mode == .widget || isEnough(last) { return finish(last) }
        // la prima può essere quella di ore fa, in un altro posto
        guard searching, last.horizontalAccuracy >= 0, -last.timestamp.timeIntervalSinceNow < 120 else { return }
        if best.map({ last.horizontalAccuracy <= $0.horizontalAccuracy }) ?? true { best = last }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        #if DEBUG
        print("APERTO_POSIZIONE \(error)") // per le prove automatiche
        #endif
        // "per ora non lo so": iOS continua a cercare da solo
        if mode != .widget, (error as? CLError)?.code == .locationUnknown { return }
        finish(mode == .widget ? manager.location : nil)
    }
}
