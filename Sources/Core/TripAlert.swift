import Foundation

/// Personne prévenue au départ et à l'arrivée. Elle relie son téléphone une seule fois,
/// avec le lien d'invitation : la même page que pour l'application web.
struct AlertContact: Codable, Equatable, Identifiable {
    var id = UUID()
    var name: String
    /// Secret partagé avec cette personne seulement : il chiffre les messages.
    var channel: String
    var isActive = true

    /// Lettres et chiffres faciles à recopier : ni « l », ni « o », ni « 0 », ni « 1 ».
    private static let alphabet = Array("abcdefghijkmnpqrstuvwxyz23456789")

    static func new(name: String) -> AlertContact {
        var generator = SystemRandomNumberGenerator()
        let secret = String((0..<20).map { _ in alphabet.randomElement(using: &generator)! })
        return AlertContact(name: String(name.prefix(24)), channel: "azz-" + secret)
    }

    /// À placer derrière le « # » du lien : canal, puis prénom du conducteur.
    func invitation(from driver: String) -> String {
        let name = driver.isEmpty ? "Un proche" : String(driver.prefix(24))
        return "\(channel).\(Base64URL.encode(Data(name.utf8)))"
    }
}

/// Façon dont un trajet annoncé se termine.
enum TripEnd { case arrived, stopped, guidanceOff }

/// Notification reçue par le proche. Mêmes champs que `windows/js/avertir.js`.
struct AlertMessage: Codable, Equatable {
    var titre: String
    var texte: String
    /// Page de suivi en direct, si le trajet est partagé.
    var lien: String?
    var t: Int64

    static func departure(driver: String, at time: Date, destination: String?, arrival: Date?, follow: String?) -> AlertMessage {
        var text = "Départ à \(clock(time))"
        if let destination { text += " vers \(destination)" }
        text += "."
        if let arrival { text += " Arrivée prévue à \(clock(arrival))." }
        if follow != nil { text += " Touchez pour suivre le trajet." }
        return AlertMessage(titre: "\(name(driver)) prend la route", texte: text, lien: follow, t: milliseconds(time))
    }

    /// « À bon port » est réservé à l'arrivée constatée : une voiture arrêtée en route n'est pas une arrivée.
    static func end(_ end: TripEnd, driver: String, at time: Date, destination: String?) -> AlertMessage {
        let title, text: String
        switch end {
        case .arrived: (title, text) = ("est à bon port", "Arrivée à \(clock(time))\(destination.map { " · \($0)" } ?? "").")
        case .stopped: (title, text) = ("est à l'arrêt", "La voiture ne bouge plus depuis \(clock(time)).")
        case .guidanceOff: (title, text) = ("a coupé le guidage", "Dernières nouvelles à \(clock(time)).")
        }
        return AlertMessage(titre: "\(name(driver)) \(title)", texte: text, lien: nil, t: milliseconds(time))
    }

    static func trial(driver: String, at time: Date) -> AlertMessage {
        AlertMessage(titre: "AZZ DRIVE",
                     texte: "Essai réussi. Ce téléphone sonnera quand \(name(driver)) prend la route, puis à l'arrivée.",
                     lien: nil, t: milliseconds(time))
    }

    private static func name(_ driver: String) -> String { driver.isEmpty ? "Votre proche" : driver }
    private static func milliseconds(_ time: Date) -> Int64 { Int64(time.timeIntervalSince1970 * 1000) }

    static func clock(_ time: Date, in zone: TimeZone = .current) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = calendar.dateComponents([.hour, .minute], from: time)
        return String(format: "%02d:%02d", parts.hour ?? 0, parts.minute ?? 0)
    }
}

/// Décide quand annoncer le départ et la fin du trajet, sans aucun geste du conducteur.
/// Départ : la voiture roule vraiment. Fin : arrivée, guidage arrêté, ou quatre minutes à l'arrêt.
struct TripAlertDetector {
    enum Event: Equatable { case departure, stopped(since: TimeInterval) }

    private(set) var isOnTrip = false
    private var movingFixes = 0
    private var stoppedSince: TimeInterval?

    static let movingSpeed = 3.0        // m/s, plus vite qu'à pied
    static let stoppedSpeed = 0.8
    static let stopDelay: TimeInterval = 240

    /// `speed` en m/s, `accuracy` en mètres, `time` en secondes.
    mutating func update(speed: Double, accuracy: Double, time: TimeInterval) -> Event? {
        guard isOnTrip else {
            movingFixes = speed > Self.movingSpeed && accuracy < 80 ? movingFixes + 1 : 0
            // Quatre positions de suite : un saut du GPS ne fait pas sonner le téléphone du proche.
            guard movingFixes >= 4 else { return nil }
            isOnTrip = true
            stoppedSince = nil
            return .departure
        }
        guard speed < Self.stoppedSpeed else { stoppedSince = nil; return nil }
        let since = stoppedSince ?? time
        stoppedSince = since
        guard time - since > Self.stopDelay else { return nil }
        reset()
        return .stopped(since: since)
    }

    /// Fin du guidage. Rend `true` si le départ avait été annoncé : la fin doit l'être aussi.
    mutating func finish() -> Bool {
        defer { reset() }
        return isOnTrip
    }

    private mutating func reset() { self = TripAlertDetector() }
}
