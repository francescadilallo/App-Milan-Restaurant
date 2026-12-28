#if DEBUG
import SwiftUI
import UIKit
import WebKit

/// Solo per le prove automatiche (ios/prova.sh), guidate da variabili d'ambiente. Non esiste nella versione per lo store.
enum Automation {
    private static let environment = ProcessInfo.processInfo.environment
    static var offline: Bool { environment["APERTO_OFFLINE"] != nil }
    static var date: Date? { environment["APERTO_DATE"].flatMap { ISO8601DateFormatter().date(from: $0) } }

    /// APERTO_LINK: come se si toccasse quel locale nel widget.
    static var link: URL? { environment["APERTO_LINK"].flatMap { URL(string: $0) } }

    /// APERTO_SCORCIATOIA: come se si toccasse quella voce tenendo premuta l'icona.
    static var shortcut: String? { environment["APERTO_SCORCIATOIA"] }

    /// APERTO_DATE: la pagina crede che sia quel momento.
    static var clock: WKUserScript? {
        date.map { WKUserScript(source: """
            { const Real = Date, shift = \(Int($0.timeIntervalSince1970 * 1000)) - Real.now();
              window.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } }; }
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true) }
    }

    /// APERTO_JS: esegue lo script e stampa il risultato.
    static func run(in webView: WKWebView) {
        guard let script = environment["APERTO_JS"] else { return }
        webView.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            switch result {
            case .success(let value): report("\(value)")
            case .failure(let error): report("ERRORE \((error as NSError).userInfo)")
            }
        }
    }

    static func report(_ text: String) {
        print("APERTO_RESULT \(text)")
        fflush(stdout)
    }

    /// APERTO_WIDGET: al posto dell'app mostra i widget con dati veri.
    static var widgetPreview: UIViewController? {
        if environment["APERTO_SIRI"] != nil { return UIHostingController(rootView: SiriPreview()) }
        return environment["APERTO_WIDGET"] == nil ? nil : UIHostingController(rootView: WidgetPreview())
    }
}

/// APERTO_SIRI: la risposta di Siri, a voce e in figura.
private struct SiriPreview: View {
    @State private var state: NearbyState?

    var body: some View {
        VStack(spacing: 24) {
            if let state {
                Text(NearbyAnswer.text(state)).font(.title3)
                NearbySnippet(state: state).clipShape(.rect(cornerRadius: 26))
            }
        }
        .padding(20)
        .task {
            let answer = await NearbyAnswer.now()
            state = answer
            let start = Date.now // la seconda volta i dati ci sono già, come dopo aver aperto l'app
            let run = (try? await OpenNearbyIntent().perform()) != nil
            print("APERTO_POSIZIONE siri in \(Date.now.timeIntervalSince(start)) secondi")
            Automation.report("siri: \(NearbyAnswer.text(answer)) comando=\(run) frasi=\(AppShortcuts.appShortcuts.count)")
        }
    }
}

private struct WidgetPreview: View {
    @State private var state: NearbyState?
    @State private var night: NearbyState = .toCheck(count: 237)
    private let locator = Locator(.quick)

    var body: some View {
        VStack(spacing: 24) {
            if let state {
                SmallView(state: state).padding(16).frame(width: 170, height: 170).background(WidgetBackground()).clipShape(.rect(cornerRadius: 26))
                MediumView(state: state).padding(16).frame(width: 364, height: 170).background(WidgetBackground()).clipShape(.rect(cornerRadius: 26))
                LockView(state: state).font(.system(size: 14)).foregroundStyle(.white).frame(width: 172, height: 76)
                HStack(spacing: 24) {
                    SmallView(state: night).padding(16).frame(width: 170, height: 170).background(WidgetBackground()).clipShape(.rect(cornerRadius: 26))
                    SmallView(state: .toCheck(count: 237)).padding(16).frame(width: 170, height: 170).background(WidgetBackground()).clipShape(.rect(cornerRadius: 26))
                }
                MediumView(state: night).padding(16).frame(width: 364, height: 170).background(WidgetBackground()).clipShape(.rect(cornerRadius: 26))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(white: 0.45))
        .task {
            let start = Date.now, before = memory()
            guard let location = await withCheckedContinuation({ done in locator.find { done.resume(returning: $0) } }) else { return Automation.report("widget senza posizione") }
            do {
                let nearby = try await Nearby(around: location.coordinate)
                let loaded = Date.now, now = Automation.date ?? .now
                let states = (0..<6).map { nearby.state(at: now.addingTimeInterval(Double($0) * 900)) }
                state = states[0]
                // di notte, senza chi è aperto: devono restare i primi che aprono
                night = nearby.state(at: now, onlyClosed: true)
                if case .opening(let next) = night, let first = next.first { print("APERTO_POSIZIONE widget di notte: \(first.name) \(first.opens ?? "")") }
                guard case .open(let count, let places) = states[0] else { return }
                Automation.report("widget aperti=\(count) primo=\(places.first?.name ?? "-") link=\(places.first?.link.absoluteString ?? "-") dati=\(loaded.timeIntervalSince(start))s calcolo=\(Date.now.timeIntervalSince(loaded))s memoria=+\(memory() - before)MB")
            } catch { Automation.report("widget errore \(error)") }
        }
    }

    private func memory() -> Int {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        _ = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) } }
        return Int(info.phys_footprint / 1_048_576)
    }
}
#endif
