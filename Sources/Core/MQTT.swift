import Foundation

/// Le strict nécessaire de MQTT 3.1.1 pour le suivi en direct : connexion, abonnement,
/// envoi sans accusé (QoS 0) et battement de cœur. Aucune dépendance, testé sous Linux.
enum MQTT {
    enum Packet: Equatable {
        /// 0 = connexion acceptée.
        case connack(UInt8)
        case publish(topic: String, payload: Data)
        case pong
        case other(UInt8)
    }

    static let ping = Data([0xC0, 0x00])
    static let disconnect = Data([0xE0, 0x00])

    static func connect(clientID: String, keepAlive: UInt16) -> Data {
        var body = string("MQTT")
        body += [0x04, 0x02] // version 3.1.1, session neuve
        body += [UInt8(keepAlive >> 8), UInt8(keepAlive & 0xFF)]
        body += string(clientID)
        return packet(0x10, body)
    }

    static func subscribe(_ filters: [String], id: UInt16) -> Data {
        var body: [UInt8] = [UInt8(id >> 8), UInt8(id & 0xFF)]
        for f in filters { body += string(f) + [0x00] }
        return packet(0x82, body)
    }

    /// `retain` : le relais garde ce message pour les personnes qui ouvrent le lien plus tard.
    static func publish(topic: String, payload: Data, retain: Bool) -> Data {
        packet(retain ? 0x31 : 0x30, string(topic) + [UInt8](payload))
    }

    /// Vrai si `topic` correspond au filtre (`+` : un niveau quelconque).
    static func matches(_ filter: String, _ topic: String) -> Bool {
        let f = filter.split(separator: "/", omittingEmptySubsequences: false)
        let t = topic.split(separator: "/", omittingEmptySubsequences: false)
        return f.count == t.count && zip(f, t).allSatisfy { $0 == "+" || $0 == $1 }
    }

    private static func string(_ s: String) -> [UInt8] {
        let u = [UInt8](s.utf8.prefix(65_535))
        return [UInt8(u.count >> 8), UInt8(u.count & 0xFF)] + u
    }

    private static func packet(_ header: UInt8, _ body: [UInt8]) -> Data {
        var out: [UInt8] = [header]
        var n = body.count
        repeat {
            let byte = UInt8(n % 128)
            n /= 128
            out.append(n > 0 ? byte | 0x80 : byte)
        } while n > 0
        return Data(out + body)
    }

    /// Reconstitue les messages reçus : une trame peut en contenir plusieurs, ou une partie d'un seul.
    struct Reader {
        private var buffer: [UInt8] = []
        /// Un message plus gros que cela n'a rien à faire ici : la connexion est à refaire.
        static let maxLength = 256 * 1024

        /// Renvoie `nil` si le flux est illisible.
        mutating func append(_ data: Data) -> [Packet]? {
            buffer += [UInt8](data)
            var packets: [Packet] = []
            while buffer.count >= 2 {
                var length = 0, shift = 0, i = 1, complete = false
                while i < buffer.count {
                    guard i <= 4 else { return nil }
                    length |= Int(buffer[i] & 0x7F) << shift
                    shift += 7
                    i += 1
                    if buffer[i - 1] & 0x80 == 0 { complete = true; break }
                }
                guard length <= Self.maxLength else { return nil }
                guard complete, buffer.count >= i + length else { break }
                guard let p = Self.parse(buffer[0], Array(buffer[i..<(i + length)])) else { return nil }
                packets.append(p)
                buffer.removeFirst(i + length)
            }
            return packets
        }

        private static func parse(_ header: UInt8, _ body: [UInt8]) -> Packet? {
            switch header >> 4 {
            case 2: return body.count >= 2 ? .connack(body[1]) : nil
            case 3:
                guard body.count >= 2 else { return nil }
                let n = Int(body[0]) << 8 | Int(body[1])
                var start = 2 + n
                if header & 0x06 != 0 { start += 2 } // identifiant présent si QoS > 0
                guard body.count >= start, let topic = String(bytes: body[2..<(2 + n)], encoding: .utf8) else { return nil }
                return .publish(topic: topic, payload: Data(body[start...]))
            case 13: return .pong
            default: return .other(header >> 4)
            }
        }
    }
}
