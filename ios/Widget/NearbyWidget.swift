import SwiftUI
import WidgetKit

struct NearbyEntry: TimelineEntry {
    let date: Date
    let state: NearbyState
}

@MainActor
final class NearbyProvider: @preconcurrency TimelineProvider {
    private let locator = Locator(isWidget: true)

    private static let example = NearbyEntry(date: .now, state: .open(count: 24, places: [("Bar Centrale", 0.12, "23:30"), ("Osteria del Corso", 0.28, "23:00"), ("Gelateria Aurora", 0.41, "00:30")].map {
        OpenPlace(id: $0.0, name: $0.0, km: $0.1, until: $0.2, link: Nearby.site)
    }))

    func placeholder(in context: Context) -> NearbyEntry { Self.example }

    func getSnapshot(in context: Context, completion: @escaping (NearbyEntry) -> Void) {
        if context.isPreview { return completion(Self.example) }
        Task { completion(await entries().first ?? Self.example) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NearbyEntry>) -> Void) {
        Task {
            let entries = await entries()
            // con i dati: un'ora e mezza già calcolata; se qualcosa è andato storto si riprova prima
            let next = entries.count > 1 ? entries.last!.date.addingTimeInterval(15 * 60) : Date.now.addingTimeInterval(20 * 60)
            completion(Timeline(entries: entries, policy: .after(next)))
        }
    }

    /// iOS chiede insieme i widget di ogni formato: il calcolo si fa una volta sola.
    private static var recent: (date: Date, task: Task<[NearbyEntry], Never>)?
    private func entries() async -> [NearbyEntry] {
        if let recent = Self.recent, Date.now.timeIntervalSince(recent.date) < 60 { return await recent.task.value }
        let task = Task { await compute() }
        Self.recent = (.now, task)
        let result = await task.value
        if result.count == 1 { Self.recent = nil } // non riuscito: al prossimo giro si riprova
        return result
    }

    private func compute() async -> [NearbyEntry] {
        let location = await withCheckedContinuation { done in locator.find { done.resume(returning: $0) } }
        guard let location else { return [NearbyEntry(date: .now, state: .noLocation)] }
        guard let nearby = try? await Nearby(around: location.coordinate) else { return [NearbyEntry(date: .now, state: .offline)] }
        return (0..<6).map { step in
            let date = Date.now.addingTimeInterval(Double(step) * 15 * 60)
            return NearbyEntry(date: date, state: nearby.state(at: date))
        }
    }
}

struct NearbyEntryView: View {
    @Environment(\.widgetFamily) private var family
    let entry: NearbyEntry

    var body: some View {
        switch family {
        case .accessoryRectangular: LockView(state: entry.state).containerBackground(.clear, for: .widget)
        case .systemMedium: MediumView(state: entry.state).containerBackground(for: .widget) { WidgetBackground() }
        default: SmallView(state: entry.state).containerBackground(for: .widget) { WidgetBackground() }
        }
    }
}

@main
struct NearbyWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "vicino", provider: NearbyProvider()) { NearbyEntryView(entry: $0) }
            .configurationDisplayName(Words.pick("Aperti vicino a te", "Open near you"))
            .description(Words.pick("Quanti locali sono aperti adesso intorno a te, e fino a che ora.", "How many places are open around you right now, and until when."))
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}
