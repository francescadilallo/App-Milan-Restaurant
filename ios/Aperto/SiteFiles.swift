import UniformTypeIdentifiers
import WebKit

/// Risponde agli indirizzi aperto://app/…: le pagine vengono dall'app, i dati dei locali dal sito,
/// con una copia sul telefono per quando manca la rete.
final class SiteFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "aperto"
    static let home = URL(string: "aperto://app/index.html")!
    static let site = Nearby.site

    private static let maxTiles = 200
    private static let freshFor: TimeInterval = 7 * 24 * 3600
    private let web = Bundle.main.bundleURL.appendingPathComponent("web", isDirectory: true)
    private let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("dati", isDirectory: true)
    private var running: [ObjectIdentifier: Task<Void, Never>] = [:]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task)
        running[id] = Task { @MainActor [weak self] in
            guard let self, let url = task.request.url else { return }
            let result: Result<Data, Error>
            do { result = .success(try await self.contents(of: url)) } catch { result = .failure(error) }
            // dopo stop non si può più rispondere, altrimenti WebKit chiude l'app
            guard self.running.removeValue(forKey: id) != nil else { return }
            switch result {
            case .success(let data):
                let type = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
                let isText = type.hasPrefix("text/") || type.hasSuffix("javascript") || type.hasSuffix("json")
                let headers = ["Content-Type": isText ? "\(type); charset=utf-8" : type, "Content-Length": String(data.count), "Cache-Control": "no-store"]
                task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
                task.didReceive(data)
                task.didFinish()
            case .failure(let error):
                task.didFailWithError(error)
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        running.removeValue(forKey: ObjectIdentifier(task))?.cancel()
    }

    private func contents(of url: URL) async throws -> Data {
        let path = String(url.path.dropFirst())
        guard !path.contains("..") else { throw URLError(.badURL) }
        if path.hasPrefix("data/") { return try await placeData(path, query: url.query) }
        return try Data(contentsOf: web.appendingPathComponent(path))
    }

    /// I riquadri hanno la data nell'indirizzo ("?v="): se la copia ha la stessa data è già quella giusta.
    private func placeData(_ path: String, query: String?) async throws -> Data {
        let name = (path as NSString).lastPathComponent, isTile = path.hasPrefix("data/t/")
        let version = (query ?? "").filter { $0.isNumber || $0 == "-" }
        let file = cache.appendingPathComponent(isTile ? "\(name)@\(version)" : name)
        if isTile, let copy = try? Data(contentsOf: file) { return copy }

        let old = isTile ? copies(of: name).first : file
        let oldData = old.flatMap { try? Data(contentsOf: $0) }
        var components = URLComponents(url: Self.site.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        components.query = query
        let request = URLRequest(url: components.url!, cachePolicy: .reloadRevalidatingCacheData, timeoutInterval: 25)
        let download = Task { @MainActor in
            #if DEBUG
            if Automation.offline { throw URLError(.notConnectedToInternet) }
            #endif
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            save(data, to: file, replacing: isTile ? copies(of: name) : [])
            return data
        }
        guard let oldData else { return try await download.value }
        // una copia recente si usa subito: quella nuova si salva intanto e vale dalla prossima apertura
        if let old, let saved = try? old.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate, -saved.timeIntervalSinceNow < Self.freshFor { return oldData }
        return await Self.quickest(download, or: oldData)
    }

    /// Con poca rete non si aspetta: dopo 2 secondi vale la copia, e quella nuova si salva per la prossima volta.
    @MainActor private static func quickest(_ download: Task<Data, Error>, or copy: Data) async -> Data {
        await withCheckedContinuation { continuation in
            var answered = false
            func answer(_ data: Data) {
                guard !answered else { return }
                answered = true
                continuation.resume(returning: data)
            }
            Task { @MainActor in answer((try? await download.value) ?? copy) }
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                answer(copy)
            }
        }
    }

    private func copies(of name: String) -> [URL] {
        let all = (try? FileManager.default.contentsOfDirectory(at: cache, includingPropertiesForKeys: nil)) ?? []
        return all.filter { $0.lastPathComponent.hasPrefix("\(name)@") }
    }

    private func save(_ data: Data, to file: URL, replacing old: [URL]) {
        let manager = FileManager.default
        try? manager.createDirectory(at: cache, withIntermediateDirectories: true)
        old.forEach { try? manager.removeItem(at: $0) }
        try? data.write(to: file, options: .atomic)
        let key = URLResourceKey.creationDateKey
        let tiles = ((try? manager.contentsOfDirectory(at: cache, includingPropertiesForKeys: [key])) ?? []).filter { $0.lastPathComponent.contains("@") }
        guard tiles.count > Self.maxTiles else { return }
        let date = { (url: URL) in (try? url.resourceValues(forKeys: [key]).creationDate) ?? .distantPast }
        tiles.sorted { date($0) < date($1) }.prefix(tiles.count - Self.maxTiles).forEach { try? manager.removeItem(at: $0) }
    }
}
