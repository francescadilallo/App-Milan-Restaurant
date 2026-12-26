import SwiftUI

/// Testi nella lingua del telefono.
enum Words {
    static var italian: Bool { Bundle.main.preferredLocalizations.first?.hasPrefix("it") ?? true }
    static func pick(_ it: String, _ en: String) -> String { italian ? it : en }

    static func near(_ n: Int) -> String { n == 1 ? pick("aperto vicino a te", "open near you") : pick("aperti vicino a te", "open near you") }
    static func toCheck(_ n: Int) -> String { n == 1 ? pick("posto qui vicino, orari da verificare", "place nearby, hours to check") : pick("posti qui vicino, orari da verificare", "places nearby, hours to check") }
    static func until(_ place: OpenPlace) -> String { place.until.map { pick("fino alle \($0)", "until \($0)") } ?? pick("24 ore", "24 hours") }
    static func problem(_ state: NearbyState) -> String {
        switch state {
        case .noLocation: pick("Apri l'app e consenti la posizione", "Open the app and allow location")
        case .offline: pick("Senza rete: riprovo tra poco", "No connection: trying again soon")
        case .open, .toCheck: pick("Nessun locale qui vicino", "No places nearby")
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
            if case .open(let count, _) = state {
                number(count, Words.near(count))
            } else if case .toCheck(let count) = state, count > 0 {
                number(count, Words.toCheck(count))
            } else {
                Text(Words.problem(state)).font(.system(size: 15, weight: .semibold)).minimumScaleFactor(0.8)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(.white)
    }

    @ViewBuilder private func number(_ count: Int, _ text: String) -> some View {
        Text("\(count)").font(.system(size: 46, weight: .semibold)).tracking(-2).minimumScaleFactor(0.6).lineLimit(1)
        Text(text).font(.system(size: 14, weight: .medium)).opacity(0.75)
    }
}

struct SmallView: View {
    let state: NearbyState

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Count(state: state)
            if case .open(_, let places) = state, let first = places.first {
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

    var body: some View {
        HStack(spacing: 18) {
            if case .open(_, let places) = state {
                Count(state: state).frame(width: 104)
                VStack(alignment: .leading, spacing: 9) {
                    ForEach(places.prefix(3)) { place in
                        Link(destination: place.link) {
                            VStack(alignment: .leading, spacing: 1) {
                                Text(place.name).font(.system(size: 15, weight: .semibold))
                                Text("\(place.distance) · \(Words.until(place))").font(.system(size: 12.5)).opacity(0.75)
                            }
                            .lineLimit(1)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }
                .frame(maxHeight: .infinity)
                .foregroundStyle(.white)
            } else {
                Count(state: state)
            }
        }
    }
}

/// Schermata di blocco
struct LockView: View {
    let state: NearbyState

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            if case .open(let count, let places) = state, let first = places.first {
                Text("\(count) \(Words.near(count))").font(.headline)
                Text(first.name)
                Text("\(first.distance) · \(Words.until(first))").opacity(0.8)
            } else if case .toCheck(let count) = state, count > 0 {
                Text("Aperto.").font(.headline)
                Text("\(count) \(Words.toCheck(count))").lineLimit(2)
            } else {
                Text("Aperto.").font(.headline)
                Text(Words.problem(state)).lineLimit(2)
            }
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
