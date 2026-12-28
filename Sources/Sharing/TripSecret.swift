import CryptoKit
import Foundation

/// Secret d'un trajet partagé (16 octets au hasard). Il donne le sujet à écouter sur le relais
/// et la clé de lecture : sans lui, un relais ou un curieux ne voit ni qui roule, ni où.
/// Même calcul que `windows/js/cle.js`. Dans le lien, il est placé derrière le « # » :
/// le navigateur du proche ne l'envoie à aucun serveur.
struct TripSecret {
    /// 22 caractères, à placer dans le lien.
    let text: String
    let topic: String
    private let key: SymmetricKey

    init() {
        let bytes = SymmetricKey(size: .bits128).withUnsafeBytes { Data($0) }
        self.init(bytes: bytes)
    }

    init(bytes: Data) {
        text = Base64URL.encode(bytes)
        topic = SHA256.hash(data: Data("azz-sujet".utf8) + bytes).prefix(12).map { String(format: "%02x", $0) }.joined()
        key = SymmetricKey(data: SHA256.hash(data: Data("azz-cle".utf8) + bytes))
    }

    private struct Envelope: Codable { var x: String }

    func seal<T: Encodable>(_ value: T) throws -> Data {
        let box = try AES.GCM.seal(JSONEncoder().encode(value), using: key)
        // Nonce de 12 octets : la forme combinée existe toujours.
        return try JSONEncoder().encode(Envelope(x: Base64URL.encode(box.combined!)))
    }

    /// `nil` si le message n'a pas été écrit avec ce secret.
    func open<T: Decodable>(_ type: T.Type, from payload: Data) -> T? {
        guard let envelope = try? JSONDecoder().decode(Envelope.self, from: payload),
              let data = Base64URL.decode(envelope.x),
              let box = try? AES.GCM.SealedBox(combined: data),
              let clear = try? AES.GCM.open(box, using: key) else { return nil }
        return try? JSONDecoder().decode(type, from: clear)
    }
}
