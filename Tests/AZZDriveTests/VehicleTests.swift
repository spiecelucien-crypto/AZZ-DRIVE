import Metal
import SceneKit
import UIKit
import XCTest
@testable import AZZDrive

/// Voitures écrites par `scripts/voitures-ios.mjs` : toutes lisibles, et bien peintes par le nuanceur traduit du web.
final class VehicleTests: XCTestCase {
    func testEveryModelLoads() throws {
        XCTAssertGreaterThan(VehicleModel.all.count, 100)
        XCTAssertEqual(Set(VehicleModel.all.map(\.id)).count, VehicleModel.all.count)
        for model in VehicleModel.all {
            let mesh = try XCTUnwrap(VehicleLibrary.mesh(model.id), model.id)
            XCTAssertEqual(mesh.card.roues.count, 4, model.id)
            XCTAssertEqual(mesh.card.cotes.map(\.count), [4, 4, 4, 4], model.id)
            let (low, high) = mesh.geometries[0].boundingBox
            XCTAssertEqual(high.z - low.z, mesh.card.l, accuracy: 0.15, model.id)
            XCTAssertGreaterThan(high.x - low.x, mesh.card.w * 0.95, model.id)
        }
    }

    func testSearchAndColors() {
        XCTAssertEqual(VehicleModel.search("citroen c3").map(\.id), ["citroen-c3"])
        XCTAssertEqual(VehicleModel.grouped(VehicleModel.all).first?.brand, "")
        XCTAssertEqual(VehicleModel.named("inconnu").id, "citadine")
        XCTAssertEqual(VehicleColor.named("rouge").hex, "#b3121b")
    }

    /// Une erreur du nuanceur ne fait pas échouer la fabrication : SceneKit dessine alors la voiture en rose.
    /// On vérifie donc l'image : du rouge sur la caisse, du noir sur les vitres, aucun rose vif.
    @MainActor
    func testPaintShader() throws {
        let image = try render(VehicleStyle(modelID: "peugeot-208", colorID: "rouge"))
        // Fond gris et ombre au sol mis à part : les proportions se comptent sur la voiture seule.
        let pixels = try rgb(image).filter { max($0.0, $0.1, $0.2) - min($0.0, $0.1, $0.2) > 12 || $0.0 < 60 }
        let total = Double(pixels.count)
        XCTAssertGreaterThan(total, 1000)
        let red = pixels.filter { $0.0 > 90 && $0.1 < 70 && $0.2 < 80 }.count
        let dark = pixels.filter { $0.0 < 45 && $0.1 < 45 && $0.2 < 50 }.count
        let pink = pixels.filter { $0.0 > 230 && $0.1 < 40 && $0.2 > 200 }.count
        XCTAssertGreaterThan(Double(red) / total, 0.12)
        XCTAssertGreaterThan(Double(dark) / total, 0.05)
        XCTAssertEqual(pink, 0)
    }

    /// Images à regarder, rangées avec les captures quand AZZ_IMAGES donne un dossier.
    @MainActor
    func testPictures() throws {
        guard let folder = ProcessInfo.processInfo.environment["AZZ_IMAGES"], !folder.isEmpty else {
            throw XCTSkip("AZZ_IMAGES absent")
        }
        for (id, color) in [("peugeot-208", "rouge"), ("bmw-serie-3", "bleu"), ("mini-cooper", "vert"), ("sportive", "jaune"), ("renault-trafic", "blanc")] {
            for (name, angle) in [("avant", Float.pi * 0.8), ("arriere", Float.pi * 0.2)] {
                let image = try render(VehicleStyle(modelID: id, colorID: color), angle: angle)
                try image.jpegData(compressionQuality: 0.85)?.write(to: URL(fileURLWithPath: folder).appendingPathComponent("voiture-\(id)-\(name).jpg"))
            }
        }
    }

    /// Vue de conduite : de trois quarts haut, comme sur la carte.
    @MainActor
    func testDrivingPictures() throws {
        guard let folder = ProcessInfo.processInfo.environment["AZZ_IMAGES"], !folder.isEmpty else {
            throw XCTSkip("AZZ_IMAGES absent")
        }
        for color in ["noir", "rouge", "blanc"] {
            for (name, environment, varnish) in [("a", 1.1, "vernis"), ("b", 0.7, "vernis"), ("c", 1.1, "vernis*.5")] as [(String, CGFloat, String)] {
                let image = try render(VehicleStyle(modelID: "peugeot-208", colorID: color), angle: 0, driving: true) { scene in
                    scene.lightingEnvironment.intensity = environment
                    scene.rootNode.enumerateHierarchy { node, _ in
                        node.geometry?.materials.forEach { m in
                            if let s = m.shaderModifiers?[.surface] {
                                m.shaderModifiers?[.surface] = s.replacingOccurrences(of: "clearCoat=vernis", with: "clearCoat=\(varnish)")
                            }
                        }
                    }
                }
                try image.jpegData(compressionQuality: 0.85)?.write(to: URL(fileURLWithPath: folder).appendingPathComponent("conduite-\(color)-\(name).jpg"))
            }
        }
    }

    @MainActor
    private func render(_ style: VehicleStyle, angle: Float = .pi * 0.8, driving: Bool = false,
                        adjust: (SCNScene) -> Void = { _ in }) throws -> UIImage {
        let scene = SCNScene()
        scene.background.contents = UIColor(white: 0.6, alpha: 1)
        VehicleLighting.apply(to: scene)
        let car = VehicleBuild(style: style)
        car.root.eulerAngles.y = angle
        scene.rootNode.addChildNode(car.root)
        let camera = SCNNode()
        camera.camera = SCNCamera()
        camera.camera?.fieldOfView = 26
        camera.position = SCNVector3(0, 2.3, 10)
        camera.look(at: SCNVector3(0, 0.6, 0))
        if driving {
            camera.camera?.usesOrthographicProjection = true
            camera.camera?.orthographicScale = 3
            camera.position = SCNVector3(0, 10, 17.3)
            camera.look(at: SCNVector3(0, 0, 0))
            scene.background.contents = UIColor(hex: "#2b3a4f")
        }
        scene.rootNode.addChildNode(camera)
        adjust(scene)
        let renderer = SCNRenderer(device: try XCTUnwrap(MTLCreateSystemDefaultDevice()), options: nil)
        renderer.scene = scene
        renderer.pointOfView = camera
        return renderer.snapshot(atTime: 0, with: CGSize(width: 1440, height: 800), antialiasingMode: .multisampling4X)
    }

    private func rgb(_ image: UIImage) throws -> [(UInt8, UInt8, UInt8)] {
        let cg = try XCTUnwrap(image.cgImage), w = 180, h = 100
        let context = try XCTUnwrap(CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
        let data = try XCTUnwrap(context.data).assumingMemoryBound(to: UInt8.self)
        return (0..<w * h).map { (data[$0 * 4], data[$0 * 4 + 1], data[$0 * 4 + 2]) }
    }
}
