import CryptoKit
import Foundation

/// Chiffrement des avis de départ et d'arrivée. Même calcul que `windows/js/canal.js` :
/// le relais reçoit une empreinte et un texte chiffré, il ne peut ni le lire ni retrouver le canal.
struct AlertChannel {
    let address: String
    private let key: SymmetricKey

    init(_ channel: String) {
        address = SHA256.hash(data: Data("azz-canal|\(channel)".utf8)).prefix(20).map { String(format: "%02x", $0) }.joined()
        key = SymmetricKey(data: SHA256.hash(data: Data("azz-cle|\(channel)".utf8)))
    }

    func seal(_ message: AlertMessage) throws -> String {
        let box = try AES.GCM.seal(JSONEncoder().encode(message), using: key)
        // Nonce de 12 octets : la forme combinée existe toujours.
        return Base64URL.encode(box.combined!)
    }

    func open(_ text: String) -> AlertMessage? {
        guard let data = Base64URL.decode(text), let box = try? AES.GCM.SealedBox(combined: data),
              let clear = try? AES.GCM.open(box, using: key) else { return nil }
        return try? JSONDecoder().decode(AlertMessage.self, from: clear)
    }
}
