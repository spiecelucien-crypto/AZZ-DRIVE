import SceneKit
import UIKit

/// Modèle du garage. Les voitures sans marque sont les silhouettes générales (« Citadine », « SUV »…).
struct VehicleModel: Decodable, Identifiable, Equatable {
    var id: String
    var marque: String
    var nom: String
    /// Silhouette de base : citadine, berline, break, suv, sportive ou utilitaire.
    var type: String

    var displayName: String { marque.isEmpty ? nom : "\(marque) \(nom)" }

    static var all: [VehicleModel] { VehicleLibrary.models }
    /// Un modèle retiré du catalogue redevient la voiture de départ.
    static func named(_ id: String) -> VehicleModel { all.first { $0.id == id } ?? all[0] }

    /// Recherche sans accents ni majuscules, sur la marque et le nom.
    static func search(_ query: String) -> [VehicleModel] {
        let words = query.split(separator: " ")
        return all.filter { model in
            words.allSatisfy { model.displayName.range(of: $0, options: [.caseInsensitive, .diacriticInsensitive]) != nil }
        }
    }

    struct Group: Identifiable {
        /// Vide pour les silhouettes générales.
        var brand: String
        var models: [VehicleModel]
        var id: String { brand }
    }

    /// Marques dans l'ordre du catalogue, silhouettes générales d'abord.
    static func grouped(_ models: [VehicleModel]) -> [Group] {
        models.reduce(into: []) { groups, model in
            if let i = groups.firstIndex(where: { $0.brand == model.marque }) { groups[i].models.append(model) }
            else { groups.append(Group(brand: model.marque, models: [model])) }
        }
    }
}

struct VehicleColor: Identifiable, Equatable {
    let id: String
    let name: String
    /// « #b3121b », comme sur le web et dans la page de suivi des proches.
    let hex: String

    var color: UIColor { UIColor(hex: hex) }

    static var all: [VehicleColor] { VehicleLibrary.colors }
    static func named(_ id: String) -> VehicleColor { all.first { $0.id == id } ?? all[0] }
}

extension UIColor {
    /// « #rrvvbb ».
    convenience init(hex: String) {
        let value = UInt32(hex.dropFirst(), radix: 16) ?? 0
        self.init(red: CGFloat(value >> 16 & 255) / 255, green: CGFloat(value >> 8 & 255) / 255,
                  blue: CGFloat(value & 255) / 255, alpha: 1)
    }
}

struct VehicleStyle: Equatable {
    var modelID: String
    var colorID: String

    static let `default` = VehicleStyle(modelID: "citadine", colorID: "noir")
}

/// Voiture montée, prête à rouler. Repère : avant vers -Z, haut vers +Y, 1 unité = 1 mètre.
final class VehicleBuild {
    let root = SCNNode()
    /// Caisse seule : elle penche et plonge, les roues restent au sol.
    let body = SCNNode()
    private let wheelRadius: Float
    private let wheelbase: Float
    private var spinning: [SCNNode] = []
    private var steering: [SCNNode] = []
    private let paint: SCNMaterial
    private let stopLight = SCNMaterial()
    private let glow: SCNNode
    private var angle: Float = 0
    private var steer: Float = 0
    private var lastBrake: Float = -1

    init(style: VehicleStyle) {
        // Le garage est contrôlé par les tests : chaque modèle du catalogue a son fichier.
        guard let mesh = VehicleLibrary.mesh(VehicleModel.named(style.modelID).id) else {
            fatalError("Voitures3D : fichier illisible pour \(style.modelID)")
        }
        let card = mesh.card
        wheelRadius = card.rayon
        wheelbase = card.empattement
        paint = Self.paintMaterial(color: VehicleColor.named(style.colorID).color, card: card)
        stopLight.lightingModel = .constant
        glow = Self.groundDecal(UIColor(red: 1, green: 0.12, blue: 0.1, alpha: 0.9),
                                width: card.w * 1.25, length: 1.5, z: card.l / 2 + 0.3, additive: true, order: -2)

        var materials: [String: SCNMaterial] = ["paint": paint, "stop": stopLight]
        for (name, look) in card.matieres {
            let m = SCNMaterial()
            m.lightingModel = .physicallyBased
            m.diffuse.contents = UIColor(hex: look.c)
            m.metalness.contents = look.metal
            m.roughness.contents = look.rug
            // Pneus et jantes sont ouverts : on en voit l'intérieur.
            m.isDoubleSided = true
            materials[name] = m
        }
        var wheel: [SCNGeometry] = [], caliper: [SCNGeometry] = []
        for (piece, geometry) in zip(card.morceaux, mesh.geometries) {
            geometry.materials = [materials[piece.m] ?? SCNMaterial()]
            switch piece.p {
            case .caisse: body.addChildNode(SCNNode(geometry: geometry))
            case .roue: wheel.append(geometry)
            case .etrier: caliper.append(geometry)
            }
        }
        root.addChildNode(body)
        addPlates(card)

        for place in card.roues {
            let pivot = SCNNode(), spin = SCNNode(), side = SCNNode()
            pivot.position = SCNVector3(place.x, wheelRadius, place.z)
            // La même roue sert des deux côtés, retournée à gauche pour montrer sa jante.
            if place.x < 0 { side.eulerAngles.y = .pi }
            wheel.forEach { side.addChildNode(SCNNode(geometry: $0)) }
            spin.addChildNode(side)
            pivot.addChildNode(spin)
            caliper.forEach { pivot.addChildNode(SCNNode(geometry: $0)) }
            root.addChildNode(pivot)
            spinning.append(spin)
            if place.avant { steering.append(pivot) }
        }

        // Ombre douce et reflet des feux sur la route : des plans transparents, bien plus légers que de vraies lumières.
        root.addChildNode(Self.groundDecal(UIColor(white: 0, alpha: 0.6), width: card.w * 1.45, length: card.l * 1.2,
                                           z: 0, additive: false, order: -4))
        root.addChildNode(Self.groundDecal(UIColor(white: 0, alpha: 0.75), width: card.w * 1.08, length: card.l * 0.98,
                                           z: 0, additive: false, order: -3))
        root.addChildNode(glow)
        setBrake(0)
    }

    /// `turnRate` en radians par seconde, positif vers la gauche. `brake` de 0 à 1.
    func animate(speed: Float, turnRate: Float, brake: Float, dt: Float) {
        angle = (angle - speed * dt / wheelRadius).truncatingRemainder(dividingBy: 2 * .pi)
        spinning.forEach { $0.eulerAngles.x = angle }
        // Angle des roues : celui du virage réellement suivi, limité comme sur une vraie voiture.
        let target = max(-0.55, min(0.55, atan2(wheelbase * turnRate, max(2.5, speed))))
        steer += (target - steer) * (1 - exp(-dt / 0.12))
        steering.forEach { $0.eulerAngles.y = steer }
        if abs(brake - lastBrake) > 0.02 { setBrake(brake) }
    }

    private func setBrake(_ brake: Float) {
        lastBrake = brake
        let power = 1.1 + 1.6 * brake
        paint.setValue(NSValue(scnVector3: SCNVector3(power, power * 0.05, power * 0.04)), forKey: "uFeu")
        stopLight.diffuse.contents = UIColor(red: 0.35 + 0.65 * CGFloat(brake), green: 0.03 + 0.2 * CGFloat(brake),
                                             blue: 0.04 + 0.19 * CGFloat(brake), alpha: 1)
        glow.opacity = CGFloat(0.07 + 0.6 * brake)
    }

    /// Peinture vernie. Vitres, phares, feux, calandre et joints de portes sont dessinés par le nuanceur
    /// du web, traduit en Metal : nets de près comme de loin, sans aucune image à charger.
    private static func paintMaterial(color: UIColor, card: VehicleMesh.Card) -> SCNMaterial {
        let m = SCNMaterial()
        m.lightingModel = .physicallyBased
        m.diffuse.contents = color
        m.metalness.contents = 0.35
        m.roughness.contents = 0.27
        m.clearCoat.contents = 1.0
        m.clearCoatRoughness.contents = 0.03
        m.isDoubleSided = true
        m.shaderModifiers = [
            .geometry: """
            #pragma varyings
            float vV;
            float vZ;
            float3 vP;
            float3 vN;
            #pragma body
            out.vV = _geometry.texcoords[0].x;
            out.vZ = _geometry.texcoords[0].y;
            out.vP = _geometry.position.xyz;
            out.vN = _geometry.normal;
            """,
            .surface: VehicleLibrary.paintShader,
        ]
        for (name, v) in zip(["uA", "uB", "uC", "uD"], card.cotes) {
            m.setValue(NSValue(scnVector4: SCNVector4(v[0], v[1], v[2], v[3])), forKey: name)
        }
        m.setValue(NSNumber(value: 0.9), forKey: "uPhare")
        return m
    }

    private func addPlates(_ card: VehicleMesh.Card) {
        for (place, isFront) in zip(card.plaques, [false, true]) {
            let node = SCNNode(geometry: SCNPlane(width: 0.52, height: 0.113))
            let m = SCNMaterial()
            m.diffuse.contents = Self.plateImage
            m.lightingModel = .constant
            m.multiply.contents = UIColor(white: 0.8, alpha: 1)
            node.geometry?.materials = [m]
            node.position = SCNVector3(0, place[0], place[1])
            if isFront { node.eulerAngles.y = .pi }
            body.addChildNode(node)
        }
    }

    private static func groundDecal(_ color: UIColor, width: Float, length: Float, z: Float, additive: Bool, order: Int) -> SCNNode {
        let plane = SCNPlane(width: CGFloat(width), height: CGFloat(length))
        let m = SCNMaterial()
        m.diffuse.contents = radial(color)
        m.lightingModel = .constant
        m.writesToDepthBuffer = false
        if additive { m.blendMode = .add }
        plane.materials = [m]
        let node = SCNNode(geometry: plane)
        node.eulerAngles.x = -.pi / 2
        node.position = SCNVector3(0, 0.01, z)
        node.renderingOrder = order
        return node
    }

    private static func radial(_ color: UIColor) -> UIImage {
        let size = CGSize(width: 64, height: 64)
        return UIGraphicsImageRenderer(size: size).image { ctx in
            // Estompé comme une vraie tache de lumière : le bord ne se devine pas.
            let alpha = color.cgColor.alpha
            let steps: [CGFloat] = [0, 0.2, 0.4, 0.6, 0.8, 1]
            let colors = steps.map { color.withAlphaComponent(alpha * pow(1 - $0 * $0, 2)).cgColor } as CFArray
            let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: steps)!
            ctx.cgContext.drawRadialGradient(gradient, startCenter: CGPoint(x: 32, y: 32), startRadius: 0,
                                             endCenter: CGPoint(x: 32, y: 32), endRadius: 32, options: [])
        }
    }

    /// Plaque « AZZ-DRIVE » au format européen.
    private static let plateImage: UIImage = {
        let size = CGSize(width: 260, height: 60)
        return UIGraphicsImageRenderer(size: size).image { ctx in
            let rect = CGRect(origin: .zero, size: size)
            UIColor.white.setFill()
            UIBezierPath(roundedRect: rect, cornerRadius: 6).fill()
            UIColor(red: 0.0, green: 0.2, blue: 0.6, alpha: 1).setFill()
            UIBezierPath(roundedRect: CGRect(x: 0, y: 0, width: 26, height: 60), cornerRadius: 6).fill()
            let attrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.monospacedSystemFont(ofSize: 34, weight: .bold),
                .foregroundColor: UIColor(red: 0.6, green: 0.0, blue: 0.05, alpha: 1),
            ]
            let text = "AZZ-DRIVE" as NSString
            let textSize = text.size(withAttributes: attrs)
            text.draw(at: CGPoint(x: 26 + (234 - textSize.width) / 2, y: (60 - textSize.height) / 2), withAttributes: attrs)
        }
    }()
}

/// Lumière commune à la carte et au garage : un ciel à refléter, deux projecteurs.
enum VehicleLighting {
    /// `reflections` : force du ciel dans la peinture. Plus basse en conduite, où la voiture est vue d'en haut
    /// et renvoie surtout le ciel : une voiture noire y virait au gris.
    static func apply(to scene: SCNScene, reflections: CGFloat = 1.1) {
        scene.lightingEnvironment.contents = sky
        scene.lightingEnvironment.intensity = reflections
        for (intensity, x, y) in [(900, -Float.pi / 2.6, Float.pi / 4), (350, -Float.pi / 7, 0)] as [(CGFloat, Float, Float)] {
            let node = SCNNode()
            node.light = SCNLight()
            node.light?.type = .directional
            node.light?.intensity = intensity
            node.eulerAngles = SCNVector3(x, y, 0)
            scene.rootNode.addChildNode(node)
        }
    }

    /// Ciel en image panoramique, sombre sur la carte de nuit : vus de biais, le toit et les flancs renvoient
    /// l'horizon, et un horizon clair blanchirait une voiture noire. Quatre bandes lumineuses glissent sur la carrosserie.
    private static let sky: UIImage = {
        let size = CGSize(width: 512, height: 256)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: size, format: format).image { ctx in
            let colors = [UIColor(hex: "#2a3a52"), UIColor(hex: "#4d5d74"), UIColor(hex: "#77869b"),
                          UIColor(hex: "#3c3f45"), UIColor(hex: "#1c1e22")].map(\.cgColor) as CFArray
            let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 0.35, 0.5, 0.56, 1])!
            ctx.cgContext.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: 0, y: size.height), options: [])
            UIColor.white.setFill()
            // Centrées sur l'avant, l'arrière et les côtés : aucune coupure au milieu du coffre.
            for i in 0...4 {
                UIBezierPath(roundedRect: CGRect(x: 128 * i - 50, y: 66, width: 100, height: 12), cornerRadius: 6).fill()
            }
        }
    }()
}
