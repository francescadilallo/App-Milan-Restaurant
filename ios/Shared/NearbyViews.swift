import SwiftUI

/// Testi nella lingua del telefono.
enum Words {
    static var italian: Bool { Bundle.main.preferredLocalizations.first?.hasPrefix("it") ?? true }
    static func pick(_ it: String, _ en: String) -> String { italian ? it : en }

    static func near(_ n: Int) -> String { n == 1 ? pick("aperto vicino a te", "open near you") : pick("aperti vicino a te", "open near you") }
    static var firstOpen: String { pick("dal primo aperto", "to the nearest open") }
    static var firstOpening: String { pick("apre il primo", "first to open") }
    static func toCheck(_ n: Int) -> String { n == 1 ? pick("posto intorno a te", "place around you") : pick("posti intorno a te", "places around you") }
    static func until(_ place: OpenPlace) -> String {
        if let opens = place.opens { return pick("apre alle \(opens)", "opens at \(opens)") }
        return place.until.map { pick("fino alle \($0)", "until \($0)") } ?? pick("24 ore", "24 hours")
    }
    static func problem(_ state: NearbyState) -> String {
        switch state {
        case .noLocation: pick("Apri l'app e consenti la posizione", "Open the app and allow location")
        case .offline: pick("Senza rete: riprovo tra poco", "No connection: trying again soon")
        case .open, .opening, .toCheck: pick("Nessun locale qui vicino", "No places nearby")
        }
    }
}

extension NearbyState {
    var places: [OpenPlace] {
        switch self {
        case .open(_, let places), .opening(let places): places
        default: []
        }
    }

    /// La cosa più utile da dire in grande, e la sua spiegazione.
    var headline: (big: String, small: String)? {
        switch self {
        case .open(let count, let places):
            if count == 0, let first = places.first { return (first.distance, Words.firstOpen) }
            return ("\(count)", Words.near(count))
        case .opening(let places): return places.first?.opens.map { ($0, Words.firstOpening) }
        case .toCheck(let count): return count > 0 ? ("\(count)", Words.toCheck(count)) : nil
        case .noLocation, .offline: return nil
        }
    }
}

struct WidgetBackground: View {
    var body: some View {
        LinearGradient(colors: [Color(red: 0.17, green: 0.25, blue: 0.62), Color(red: 0.09, green: 0.13, blue: 0.35)], startPoint: .top, endPoint: .bottom)
    }
}

private struct Count: View {
    let state: NearbyState

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Image("LaunchMark").resizable().scaledToFit().frame(width: 30, height: 30).accessibilityHidden(true)
            Spacer(minLength: 4)
            if let headline = state.headline {
                number(headline.big, headline.small)
            } else {
                Text(Words.problem(state)).font(.system(size: 15, weight: .semibold)).minimumScaleFactor(0.8)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(.white)
    }

    @ViewBuilder private func number(_ big: String, _ text: String) -> some View {
        Text(big).font(.system(size: 46, weight: .semibold)).tracking(-2).minimumScaleFactor(0.6).lineLimit(1)
        Text(text).font(.system(size: 14, weight: .medium)).opacity(0.75)
    }
}

struct SmallView: View {
    let state: NearbyState

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Count(state: state)
            if let first = state.places.first {
                VStack(alignment: .leading, spacing: 1) {
                    Text(first.name).font(.system(size: 13, weight: .semibold))
                    Text(Words.until(first)).font(.system(size: 12)).opacity(0.75)
                }
                .lineLimit(1)
                .foregroundStyle(.white)
            }
        }
    }
}

struct MediumView: View {
    let state: NearbyState
    var links = true // nel riquadro di Comandi Rapidi si legge soltanto

    var body: some View {
        HStack(spacing: 18) {
            if !state.places.isEmpty {
                Count(state: state).frame(width: 104)
                VStack(alignment: .leading, spacing: 9) {
                    ForEach(state.places.prefix(3)) { place in
                        if links { Link(destination: place.link) { row(place) } } else { row(place) }
                    }
                }
                .frame(maxHeight: .infinity)
                .foregroundStyle(.white)
            } else {
                Count(state: state)
            }
        }
    }

    private func row(_ place: OpenPlace) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(place.name).font(.system(size: 15, weight: .semibold))
            Text("\(place.distance) · \(Words.until(place))").font(.system(size: 12.5)).opacity(0.75)
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Schermata di blocco
struct LockView: View {
    let state: NearbyState

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            if let headline = state.headline {
                if let first = state.places.first {
                    Text(first.opens == nil ? "\(headline.big) \(headline.small)" : "\(headline.small.prefix(1).uppercased() + headline.small.dropFirst()): \(headline.big)").font(.headline)
                    Text(first.name)
                    Text("\(first.distance) · \(Words.until(first))").opacity(0.8)
                } else {
                    Text("Aperto.").font(.headline)
                    Text("\(headline.big) \(headline.small)").lineLimit(2)
                }
            } else {
                Text("Aperto.").font(.headline)
                Text(Words.problem(state)).lineLimit(2)
            }
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
