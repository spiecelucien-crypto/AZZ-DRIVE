import Foundation

/// Paramètres lus dans Info.plist (remplis depuis Config/Secrets.xcconfig).
/// Une valeur vide désactive proprement la fonction correspondante.
enum AppConfig {
    private static func value(_ key: String) -> String? {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: key) as? String else { return nil }
        let v = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return v.isEmpty || v.hasPrefix("$(") ? nil : v
    }

    static var spotifyClientID: String? { value("SpotifyClientID") }
    static let spotifyRedirectURI = "azzdrive-spotify://callback"
    static let spotifyCallbackScheme = "azzdrive-spotify"

    /// Relais publics du temps réel, les mêmes que `windows/js/live.js`.
    static let relayURLs = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"]
        .compactMap(URL.init(string:))

    /// Page ouverte par les proches. Le secret est derrière le « # » : il n'est envoyé à aucun serveur.
    static func followPageURL(secret: String) -> URL {
        URL(string: "https://vitrioweb.be/azz-drive/app/suivre.html#\(secret)")!
    }

    /// Relais des avis de départ et d'arrivée (dossier `relais/`), et l'adresse web dont il accepte les messages.
    static let alertRelayURL = URL(string: "https://azz-relais.relaispose.workers.dev")!
    static let webOrigin = "https://vitrioweb.be"

    /// Page ouverte une seule fois par la personne à prévenir, pour relier son téléphone.
    static func alertInvitationURL(_ invitation: String) -> URL {
        URL(string: "https://vitrioweb.be/azz-drive/app/proche.html#\(invitation)")!
    }

    static var isSpotifyConfigured: Bool { spotifyClientID != nil }
}
