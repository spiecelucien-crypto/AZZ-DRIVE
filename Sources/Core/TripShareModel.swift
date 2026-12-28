import Foundation

/// Messages du suivi en direct, identiques à ceux de l'application web
/// (`windows/js/share.js` et `suivre.js`) : la même page « Suivre le trajet » lit les deux.
/// Ils ne partent jamais tels quels : `TripSecret` les chiffre avant l'envoi.
enum TripStatus: String, Codable { case enRoute = "en route", arrive = "arrivé", termine = "terminé" }

/// Envoyé au départ et à chaque nouvel itinéraire, puis réduit au mot de la fin.
struct TripInfo: Codable, Equatable {
    struct Destination: Codable, Equatable {
        var title: String
        /// [longitude, latitude]
        var coord: [Double]
    }
    struct Car: Codable, Equatable {
        /// Silhouette générale, puis modèle précis quand il y en a un : la page de suivi dessine la même voiture.
        var model: String
        var vid = ""
        var color: String
        var plate = ""
    }

    var name: String
    var status: TripStatus
    var car: Car?
    var dest: Destination?
    /// Tracé allégé, encodé en « polyline » à 5 décimales.
    var route: String?
    var length: Double?
    var startedAt: Int64?
    var t: Int64?
}

/// Position envoyée toutes les 2 à 5 secondes (≈ 150 octets).
struct TripPosition: Codable, Equatable {
    /// [longitude, latitude]
    var c: [Double]
    var h: Int
    /// km/h
    var v: Int
    /// Mètres et secondes restants, heure d'arrivée (ms depuis 1970).
    var rem: Int
    var remT: Int
    var eta: Int64
    var t: Int64
    var status: TripStatus

    init(point: GeoPoint, heading: Double, speed: Double, remainingDistance: Double, remainingTime: Double,
         nowMs: Int64, status: TripStatus = .enRoute) {
        c = [Self.round6(point.longitude), Self.round6(point.latitude)]
        h = Int(heading.rounded())
        v = Int((max(0, speed) * 3.6).rounded())
        rem = Int(max(0, remainingDistance).rounded())
        remT = Int(max(0, remainingTime).rounded())
        eta = nowMs + Int64(max(0, remainingTime) * 1000)
        t = nowMs
        self.status = status
    }

    private static func round6(_ v: Double) -> Double { (v * 1_000_000).rounded() / 1_000_000 }
}

/// Reçu quand un proche a la page de suivi ouverte (toutes les 25 s).
struct TripViewerMessage: Codable { var id: String; var name: String? }

/// Petit mot envoyé par un proche depuis la page de suivi.
struct TripReactionMessage: Codable { var name: String?; var text: String }

struct TripReaction: Equatable {
    var from: String
    var text: String
    var atMs: Int64

    /// Le texte vient d'une autre personne : il est raccourci avant d'être affiché ou lu à voix haute.
    init?(_ m: TripReactionMessage, nowMs: Int64) {
        let text = m.text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }
        self.text = String(text.prefix(80))
        let name = (m.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        from = name.isEmpty ? "Un proche" : String(name.prefix(24))
        atMs = nowMs
    }
}

/// Encodage « polyline » de Google, à 5 décimales, comme `encodePolyline` dans `windows/js/geo.js`.
enum Polyline {
    static func encode(_ points: [GeoPoint]) -> String {
        var out: [UInt8] = []
        var lat = 0, lon = 0
        for p in points {
            let y = Int((p.latitude * 1e5).rounded()), x = Int((p.longitude * 1e5).rounded())
            append(y - lat, to: &out)
            append(x - lon, to: &out)
            lat = y
            lon = x
        }
        return String(decoding: out, as: UTF8.self)
    }

    private static func append(_ value: Int, to out: inout [UInt8]) {
        var v = value < 0 ? ~(value << 1) : value << 1
        while v >= 0x20 {
            out.append(UInt8((0x20 | (v & 0x1F)) + 63))
            v >>= 5
        }
        out.append(UInt8(v + 63))
    }
}

/// Base64 sans caractère spécial, utilisable dans un lien.
enum Base64URL {
    static func encode(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    static func decode(_ s: String) -> Data? {
        let t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        return Data(base64Encoded: t + String(repeating: "=", count: (4 - t.count % 4) % 4))
    }
}

/// Décide quand envoyer une position : assez souvent pour que le suivi soit vivant,
/// assez rarement pour ne coûter ni batterie, ni données, ni fluidité.
struct ShareThrottle {
    var minInterval: TimeInterval
    var maxInterval: TimeInterval
    var distanceTrigger: Double

    private var lastTime: TimeInterval?
    private var lastPoint: GeoPoint?

    init(minInterval: TimeInterval = 2, maxInterval: TimeInterval = 5, distanceTrigger: Double = 25) {
        self.minInterval = minInterval
        self.maxInterval = maxInterval
        self.distanceTrigger = distanceTrigger
    }

    mutating func shouldPublish(point: GeoPoint, time: TimeInterval) -> Bool {
        if let lastTime, let lastPoint {
            let elapsed = time - lastTime
            guard elapsed >= minInterval,
                  elapsed >= maxInterval || Geo.distance(lastPoint, point) >= distanceTrigger else { return false }
        }
        lastTime = time
        lastPoint = point
        return true
    }
}
