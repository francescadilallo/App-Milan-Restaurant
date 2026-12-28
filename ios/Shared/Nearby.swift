import CoreLocation
import JavaScriptCore

struct OpenPlace: Identifiable {
    let id: String
    let name: String
    let km: Double
    let until: String? // nil = aperto 24 ore
    var opens: String? = nil // se adesso è chiuso: quando apre
    let link: URL

    var distance: String {
        km < 1 ? "\(Int((km * 100).rounded()) * 10) m"
            : "\(km.formatted(.number.precision(.fractionLength(km < 10 ? 1 : 0)))) km"
    }
}

/// Quello che il widget mostra in un certo momento.
enum NearbyState {
    case open(count: Int, places: [OpenPlace])
    case opening(places: [OpenPlace]) // nessun aperto confermato: i primi che aprono, entro 12 ore
    case toCheck(count: Int) // non si sa neanche quello: quanti posti ci sono qui vicino
    case noLocation
    case offline
}

/// Trova i locali aperti intorno a un punto. Legge i dati riga per riga: i widget hanno pochissima memoria.
/// Se è aperto o no lo decide hours.js, lo stesso file che usa l'app.
struct Nearby {
    static let site = URL(string: "https://francescadilallo.github.io/App-Milan-Restaurant/")!
    static let nearKm = 1.5, farKm = 6.0, maxPlaces = 1500 // più di quanti ne abbia il centro di Roma o Firenze entro nearKm

    private struct Place { let id, name, tile, json: String; let km: Double }
    private let places: [Place]
    private let total: Int // tutti i locali entro nearKm, anche senza orari
    private let context: JSContext

    /// `hurry`: basta l'elenco scaricato negli ultimi giorni, per rispondere subito.
    init(around point: CLLocationCoordinate2D, hurry: Bool = false) async throws {
        let (cities, version) = try await Self.readIndex(hurry: hurry)
        var found: [Place] = [], total = 0
        for tile in Self.tiles(around: point, km: Self.farKm) {
            guard let data = try await Self.tile(tile, version: version) else { continue }
            let (places, near) = Self.read(data, tile: tile, cities: cities, around: point)
            found += places
            total += near
        }
        self.total = total
        places = Array(found.sorted { $0.km < $1.km }.prefix(Self.maxPlaces))

        guard let context = JSContext(), let file = Self.hoursFile, let source = try? String(contentsOf: file, encoding: .utf8) else { throw URLError(.cannotOpenFile) }
        context.evaluateScript(source)
        context.evaluateScript("""
            const places = [\(places.map(\.json).joined(separator: ","))];
            globalThis.openAt = ms => { const d = new Date(ms); return places.map(p => {
              const s = Hours.getStatus(p, d);
              if (s.state === 'closed' && s.opensIn <= 720) return `+${s.opensIn} ${s.opensAt}`;
              return s.state !== 'open' ? '' : s.allDay ? '24' : s.closesIn >= 15 ? s.closesAt : ''; }); };
            """)
        self.context = context
    }

    func state(at date: Date, onlyClosed: Bool = false) -> NearbyState {
        let result = context.objectForKeyedSubscript("openAt")?.call(withArguments: [date.timeIntervalSince1970 * 1000])?.toArray() as? [String]
        guard let result, result.count == places.count else { return .offline } // non deve sembrare "tutto chiuso"
        let known = zip(places, result).filter { !$0.1.isEmpty }
        let open = onlyClosed ? [] : known.filter { !$0.1.hasPrefix("+") } // onlyClosed: per le prove
        if open.isEmpty {
            let next = opening(known)
            return next.isEmpty ? .toCheck(count: total) : .opening(places: next)
        }
        return .open(count: open.filter { $0.0.km <= Self.nearKm }.count, places: open.prefix(4).map { place, until in
            OpenPlace(id: place.id, name: place.name, km: place.km, until: until == "24" ? nil : until, link: PlaceLink.url(id: place.id, tile: place.tile))
        })
    }

    /// Chi apre per primo ("+249 06:30"), a due passi se c'è; a pari orario il più vicino.
    private func opening(_ closed: [(Place, String)]) -> [OpenPlace] {
        let near = closed.filter { $0.0.km <= Self.nearKm }
        return (near.isEmpty ? closed : near).compactMap { place, text -> (Int, OpenPlace)? in
            let parts = text.dropFirst().split(separator: " ")
            guard parts.count == 2, let wait = Int(parts[0]) else { return nil }
            return (wait, OpenPlace(id: place.id, name: place.name, km: place.km, until: nil, opens: String(parts[1]), link: PlaceLink.url(id: place.id, tile: place.tile)))
        }
        .sorted { ($0.0, $0.1.km) < ($1.0, $1.1.km) }.prefix(4).map(\.1)
    }

    private static var hoursFile: URL? {
        Bundle.main.url(forResource: "hours", withExtension: "js") ?? Bundle.main.url(forResource: "hours", withExtension: "js", subdirectory: "web")
    }

    /// nil = il file non esiste (per esempio in mare aperto)
    private static func fetch(_ path: String) async throws -> Data? {
        let (data, response) = try await URLSession.shared.data(for: URLRequest(url: site.appendingPathComponent(path), timeoutInterval: 20))
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 404 { return nil }
        guard status == 200 else { throw URLError(.badServerResponse) }
        return data
    }

    /// Il riquadro si scarica una volta per versione dei dati e si legge dal disco, senza portarlo tutto in memoria.
    private static func tile(_ name: String, version: String) async throws -> Data? {
        let manager = FileManager.default
        let folder = manager.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("riquadri")
        let file = folder.appendingPathComponent("\(name)@\(version)")
        if let copy = try? Data(contentsOf: file, options: .alwaysMapped) { return copy }
        var parts = URLComponents(url: site.appendingPathComponent("data/t/\(name).json"), resolvingAgainstBaseURL: false)!
        parts.query = "v=\(version)"
        let (download, response) = try await URLSession.shared.download(for: URLRequest(url: parts.url!, timeoutInterval: 20))
        defer { try? manager.removeItem(at: download) }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 404 { return nil }
        guard status == 200 else { throw URLError(.badServerResponse) }
        try? manager.createDirectory(at: folder, withIntermediateDirectories: true)
        // si tengono solo i riquadri di questa versione, e non troppi
        let saved = (try? manager.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        let current = saved.filter { $0.lastPathComponent.hasSuffix("@\(version)") }
        (current.count >= 12 ? saved : saved.filter { !current.contains($0) }).forEach { try? manager.removeItem(at: $0) }
        try? manager.moveItem(at: download, to: file)
        return try Data(contentsOf: manager.fileExists(atPath: file.path) ? file : download, options: .alwaysMapped)
    }

    /// I nomi dei comuni (servono per il giorno del patrono) e la versione dei dati.
    private static func readIndex(hurry: Bool) async throws -> ([Int: String], String) {
        let copy = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("indice.json")
        let saved = (try? copy.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate
        let data: Data
        if hurry, let saved, saved.timeIntervalSinceNow > -3 * 86400, let kept = try? Data(contentsOf: copy) {
            data = kept
        } else {
            guard let fresh = try await fetch("data/index.json") else { throw URLError(.badServerResponse) }
            try? fresh.write(to: copy, options: .atomic)
            data = fresh
        }
        // "cities":[["Roma","RM",…],["Milano",…  Letto a mano: aprire tutto il JSON costerebbe troppa memoria
        let quote = UInt8(ascii: "\""), bracket = UInt8(ascii: "[")
        guard let start = data.range(of: Data(#""cities":["#.utf8))?.upperBound, let end = data.range(of: Data(#""regions":"#.utf8))?.lowerBound else { throw URLError(.cannotParseResponse) }
        var names: [Int: String] = [:]
        for city in data[start..<end].split(separator: bracket) {
            guard city.first == quote, let close = city.dropFirst().firstIndex(of: quote), let comma = city.dropLast(2).lastIndex(of: UInt8(ascii: ",")) else { continue }
            let number = String(decoding: city[(comma + 1)...].prefix { $0 >= 48 && $0 <= 57 }, as: UTF8.self)
            if let id = Int(number) { names[id] = String(decoding: city[(city.startIndex + 1)..<close], as: UTF8.self) }
        }
        let head = String(decoding: data[..<start], as: UTF8.self) // {"updated":"2026-12-26","build":1798300000,"cities":[
        return (names, head.filter(\.isNumber))
    }

    static func tiles(around point: CLLocationCoordinate2D, km: Double) -> [String] {
        let dLat = km / 111.2, dLon = dLat / cos(point.latitude * .pi / 180)
        let rows = Int(floor((point.latitude - dLat) * 10))...Int(floor((point.latitude + dLat) * 10))
        let columns = Int(floor((point.longitude - dLon) * 10))...Int(floor((point.longitude + dLon) * 10))
        return rows.flatMap { y in columns.map { "\(y)_\($0)" } }
    }

    private struct Row: Decodable {
        let id, name: String
        let hours: [String?]
        let holidayHours: String?
        let c: Int
    }
    private struct Point: Decodable { let latitude, longitude: Double }
    private struct Times: Encodable { let city: String; let hours: [String?]; let holidayHours: String? }

    /// Stessa formula di distKm in docs/store.js, così app e widget contano gli stessi locali.
    private static func distance(from a: CLLocationCoordinate2D, to b: Point) -> Double {
        let rad = Double.pi / 180
        let x = pow(sin((b.latitude - a.latitude) * rad / 2), 2)
            + cos(a.latitude * rad) * cos(b.latitude * rad) * pow(sin((b.longitude - a.longitude) * rad / 2), 2)
        return 12742 * asin(sqrt(x))
    }

    /// Ogni riga del file è un locale. Restituisce quelli con gli orari e quanti ce ne sono in tutto entro nearKm.
    private static func read(_ data: Data, tile: String, cities: [Int: String], around point: CLLocationCoordinate2D) -> ([Place], Int) {
        let decoder = JSONDecoder(), encoder = JSONEncoder(), mark = Data(#""hours":["#.utf8)
        var near = 0
        let places = data.split(separator: UInt8(ascii: "\n")).compactMap { line in autoreleasepool { () -> Place? in
            let json = Data(line.last == UInt8(ascii: ",") ? line.dropLast() : line)
            guard let at = try? decoder.decode(Point.self, from: json) else { return nil }
            let km = distance(from: point, to: at)
            if km <= nearKm { near += 1 }
            guard km <= farKm, json.range(of: mark) != nil, let row = try? decoder.decode(Row.self, from: json) else { return nil }
            let times = Times(city: cities[row.c] ?? "", hours: row.hours, holidayHours: row.holidayHours)
            guard let text = try? encoder.encode(times) else { return nil }
            return Place(id: row.id, name: row.name, tile: tile, json: String(decoding: text, as: UTF8.self), km: km)
        } }
        return (places, near)
    }
}

/// Il link dal widget alla scheda di un locale: apertoapp://locale/<id>@<riquadro>
enum PlaceLink {
    static func url(id: String, tile: String) -> URL {
        var parts = URLComponents()
        parts.scheme = "apertoapp"
        parts.host = "locale"
        parts.path = "/\(id)@\(tile)"
        return parts.url!
    }

    /// La parte dopo # che l'app web capisce; nil se il link non è valido.
    static func fragment(_ url: URL) -> String? {
        url.scheme == "apertoapp" && url.host == "locale" ? fragment(place: url.lastPathComponent) : nil
    }

    static func fragment(place: String) -> String? {
        guard place.range(of: #"^[A-Za-z0-9_-]+@-?\d+_-?\d+$"#, options: .regularExpression) != nil else { return nil }
        return "locale=" + place.replacingOccurrences(of: "@", with: "%40")
    }
}
