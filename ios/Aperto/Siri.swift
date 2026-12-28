import AppIntents
import CoreLocation
import SwiftUI

/// "Cosa c'è di aperto con Aperto": risponde senza aprire l'app, con lo stesso calcolo dei widget.
struct OpenNearbyIntent: AppIntent {
    static let title: LocalizedStringResource = "Locali aperti vicino a me"
    static let description = IntentDescription("Dice quali bar e ristoranti sono aperti adesso intorno a te.")

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let state = await NearbyAnswer.now()
        return .result(dialog: IntentDialog(stringLiteral: NearbyAnswer.text(state)), view: NearbySnippet(state: state))
    }
}

struct AppShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: OpenNearbyIntent(), phrases: [
            "Cosa c'è di aperto con \(.applicationName)",
            "Chi è aperto con \(.applicationName)",
            "Locali aperti con \(.applicationName)",
            "Trova un locale con \(.applicationName)",
        ], shortTitle: "Aperti vicino a me", systemImageName: "fork.knife")
    }
}

struct NearbySnippet: View {
    let state: NearbyState
    var body: some View {
        MediumView(state: state).padding(16).frame(height: 170).frame(maxWidth: .infinity).background(WidgetBackground())
    }
}

enum NearbyAnswer {
    @MainActor
    static func now() async -> NearbyState {
        guard let point = await position() else { return .noLocation }
        guard let nearby = try? await Nearby(around: point) else { return .offline }
        #if DEBUG
        return nearby.state(at: Automation.date ?? .now)
        #else
        return nearby.state(at: .now)
        #endif
    }

    /// Siri non può aspettare: dopo 4 secondi vale l'ultima posizione trovata dall'app.
    @MainActor
    private static func position() async -> CLLocationCoordinate2D? {
        let locator = Locator(.quick)
        guard locator.isAllowed else { return nil }
        let found: CLLocation? = await withCheckedContinuation { continuation in
            var answered = false
            func answer(_ location: CLLocation?) {
                guard !answered else { return }
                answered = true
                continuation.resume(returning: location)
            }
            locator.find { answer($0) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 4) { withExtendedLifetime(locator) { answer(nil) } }
        }
        return found?.coordinate ?? LastSpot.value
    }

    static func text(_ state: NearbyState) -> String {
        switch state {
        case .open(let count, let places):
            guard let first = places.first else { return Words.problem(state) }
            if count == 0 {
                return Words.pick("Il primo locale aperto è \(first.name), a \(first.distance), \(Words.until(first)).",
                                  "The nearest open place is \(first.name), \(first.distance) away, \(Words.until(first)).")
            }
            let list = places.prefix(3).map { "\($0.name), \(Words.until($0))" }.joined(separator: "; ")
            return count == 1 ? Words.pick("C'è un locale aperto vicino a te: \(list).", "There is one place open near you: \(list).")
                : Words.pick("Ci sono \(count) locali aperti vicino a te. I più vicini: \(list).", "There are \(count) places open near you. The closest: \(list).")
        case .opening(let places):
            guard let first = places.first, let time = first.opens else { return Words.problem(state) }
            return Words.pick("Non risulta aperto nessun locale qui vicino. Il primo che apre è \(first.name), alle \(time).",
                              "No place nearby is listed as open. The first to open is \(first.name), at \(time).")
        case .toCheck(let count) where count > 0:
            return Words.pick("Intorno a te ci sono \(count) posti, ma non ne conosco gli orari. Apri l'app per vederli.",
                              "There are \(count) places around you, but I don't know their hours. Open the app to see them.")
        default: return Words.problem(state)
        }
    }
}

/// L'ultima posizione, a circa 100 metri: resta sul telefono e serve solo a Siri.
enum LastSpot {
    private static let key = "ultimaPosizione"

    static var value: CLLocationCoordinate2D? {
        guard let spot = UserDefaults.standard.array(forKey: key) as? [Double], spot.count == 2 else { return nil }
        return CLLocationCoordinate2D(latitude: spot[0], longitude: spot[1])
    }

    static func save(_ point: CLLocationCoordinate2D) {
        UserDefaults.standard.set([point.latitude, point.longitude].map { ($0 * 1000).rounded() / 1000 }, forKey: key)
    }
}
