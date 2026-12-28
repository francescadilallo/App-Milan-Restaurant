import CoreSpotlight
import UniformTypeIdentifiers

/// I preferiti si trovano anche nella ricerca dell'iPhone. L'elenco resta sul telefono.
@MainActor
enum Spotlight {
    struct Favorite: Equatable {
        let place, name, detail: String // place: <id>@<riquadro>, come nei link del widget

        init?(_ row: [String: Any]) {
            guard let place = row["place"] as? String, let name = row["name"] as? String, PlaceLink.fragment(place: place) != nil else { return nil }
            self.place = place
            self.name = name
            detail = row["detail"] as? String ?? ""
        }
    }

    private static let domain = "preferiti"
    private static var saved: [Favorite]?
    private static var working: Task<Void, Never>?

    /// L'elenco intero, ogni volta che cambia. Uno alla volta: così vale sempre l'ultimo.
    static func save(_ favorites: [Favorite]) {
        guard favorites != saved else { return }
        saved = favorites
        let before = working
        working = Task {
            await before?.value
            do {
                try await replace(with: favorites)
                #if DEBUG
                print("APERTO_POSIZIONE preferiti nella ricerca=\(favorites.count) primo=\(favorites.first?.place ?? "-")")
                #endif
            } catch {
                saved = nil // si riprova al prossimo cambiamento
                #if DEBUG
                print("APERTO_POSIZIONE ricerca errore \(error)")
                #endif
            }
        }
    }

    /// Il servizio di sistema a volte non risponde subito: si riprova una volta.
    private static func replace(with favorites: [Favorite]) async throws {
        let index = CSSearchableIndex.default()
        for last in [false, true] {
            do {
                try await index.deleteSearchableItems(withDomainIdentifiers: [domain])
                if !favorites.isEmpty { try await index.indexSearchableItems(favorites.map(item)) }
                return
            } catch {
                if last { throw error }
                try await Task.sleep(nanoseconds: 2_000_000_000)
            }
        }
    }

    private static func item(_ favorite: Favorite) -> CSSearchableItem {
        let about = CSSearchableItemAttributeSet(contentType: .item)
        about.title = favorite.name
        about.contentDescription = favorite.detail
        let item = CSSearchableItem(uniqueIdentifier: favorite.place, domainIdentifier: domain, attributeSet: about)
        item.expirationDate = .distantFuture // altrimenti sparisce dopo un mese
        return item
    }

    /// Il locale toccato nella ricerca.
    nonisolated static func place(_ activity: NSUserActivity) -> String? {
        activity.activityType == CSSearchableItemActionType ? activity.userInfo?[CSSearchableItemActivityIdentifier] as? String : nil
    }
}
