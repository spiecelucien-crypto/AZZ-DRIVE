import SceneKit
import UIKit

/// Voitures 3D partagées avec l'application web : `scripts/voitures-ios.mjs` écrit les formes,
/// la liste des modèles, les couleurs et le nuanceur de carrosserie dans le dossier `Voitures3D`.
enum VehicleLibrary {
    private struct Catalogue: Decodable {
        struct Paint: Decodable { var id: String, nom: String, hex: String }
        var voitures: [VehicleModel]
        var couleurs: [Paint]
    }

    private static func url(_ name: String, _ type: String) -> URL? {
        Bundle.main.url(forResource: name, withExtension: type, subdirectory: "Voitures3D")
    }

    /// Fichiers livrés avec l'app et contrôlés par les tests : leur absence serait une erreur de fabrication.
    private static let catalogue: Catalogue = {
        guard let url = url("catalogue", "json"), let data = try? Data(contentsOf: url),
              let catalogue = try? JSONDecoder().decode(Catalogue.self, from: data) else {
            fatalError("Voitures3D/catalogue.json absent ou illisible : relancer scripts/voitures-ios.mjs")
        }
        return catalogue
    }()

    static let models: [VehicleModel] = catalogue.voitures
    static let colors: [VehicleColor] = catalogue.couleurs.map { VehicleColor(id: $0.id, name: $0.nom, hex: $0.hex) }
    static let paintShader = url("peinture.metal", "txt").flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""

    static func mesh(_ id: String) -> VehicleMesh? {
        url(id, "azz").flatMap { try? Data(contentsOf: $0) }.flatMap { VehicleMesh(compressed: $0) }
    }
}

/// Une voiture telle qu'elle est écrite dans son fichier : une fiche JSON, puis les sommets.
/// Mètres, avant vers -Z, haut vers +Y, roues posées sur y = 0.
struct VehicleMesh {
    struct Card: Decodable {
        struct Wheel: Decodable { var x: Float, z: Float, avant: Bool }
        struct Look: Decodable { var c: String, metal: CGFloat, rug: CGFloat }
        struct Piece: Decodable {
            enum Part: String, Decodable { case caisse, roue, etrier }
            /// Matière.
            var m: String
            /// Sommets, puis indices.
            var n: Int, i: Int
            /// Porte les informations du nuanceur de carrosserie (vitres et zones).
            var peinture: Bool
            var p: Part
        }
        var l: Float, w: Float, rayon: Float, empattement: Float
        /// Hauteur et position en longueur des deux plaques, arrière puis avant.
        var plaques: [[Float]]
        var roues: [Wheel]
        /// Cotes lues par le nuanceur : uA, uB, uC et uD.
        var cotes: [[Float]]
        var matieres: [String: Look]
        var morceaux: [Piece]
    }

    let card: Card
    /// Même ordre que `card.morceaux`.
    let geometries: [SCNGeometry]

    init?(compressed: Data) {
        guard let raw = try? (compressed as NSData).decompressed(using: .zlib) as Data, raw.count > 4 else { return nil }
        let bytes = [UInt8](raw)
        let size = Int(bytes[0]) | Int(bytes[1]) << 8 | Int(bytes[2]) << 16 | Int(bytes[3]) << 24
        guard bytes.count > 4 + size,
              let card = try? JSONDecoder().decode(Card.self, from: Data(bytes[4..<4 + size])) else { return nil }
        let expected = card.morceaux.reduce(0) { $0 + $1.n * 2 * ($1.peinture ? 8 : 6) + $1.i * 2 }
        guard bytes.count == 4 + size + expected else { return nil }

        var offset = 4 + size
        /// Suite d'écarts sur 16 bits : tous les octets faibles, puis tous les octets forts.
        func channel(_ count: Int) -> [UInt16] {
            var value: UInt16 = 0
            let low = offset, high = offset + count
            offset += count * 2
            return (0..<count).map { k in
                value &+= UInt16(bytes[low + k]) | UInt16(bytes[high + k]) << 8
                return value
            }
        }
        func signed(_ count: Int, _ scale: Float) -> [Float] { channel(count).map { Float(Int16(bitPattern: $0)) / scale } }

        self.card = card
        geometries = card.morceaux.map { piece in
            let n = piece.n
            let position = (0..<3).map { _ in signed(n, 8192) }
            let normal = (0..<3).map { _ in signed(n, 2047) }
            var sources = [
                SCNGeometrySource(vertices: (0..<n).map { SCNVector3(position[0][$0], position[1][$0], position[2][$0]) }),
                SCNGeometrySource(normals: (0..<n).map { SCNVector3(normal[0][$0], normal[1][$0], normal[2][$0]) }),
            ]
            if piece.peinture {
                let glass = signed(n, 8192), zone = signed(n, 1)
                sources.append(SCNGeometrySource(textureCoordinates: (0..<n).map { CGPoint(x: CGFloat(glass[$0]), y: CGFloat(zone[$0])) }))
            }
            return SCNGeometry(sources: sources, elements: [SCNGeometryElement(indices: channel(piece.i), primitiveType: .triangles)])
        }
    }
}
