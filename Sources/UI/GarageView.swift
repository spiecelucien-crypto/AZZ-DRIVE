import SceneKit
import SwiftUI

/// Garage : plus de cent modèles, classés par marque, avec la voiture qui tourne en haut de l'écran.
struct GarageView: View {
    @EnvironmentObject private var settings: AppSettings
    @State private var query = ""

    var body: some View {
        VStack(spacing: 0) {
            VStack(spacing: 10) {
                VehiclePreview(style: settings.vehicleStyle).frame(height: 210)
                VehicleColorPicker()
            }
            .padding(.bottom, 12)
            .background(Theme.background)

            List {
                ForEach(VehicleModel.grouped(VehicleModel.search(query))) { group in
                    Section(group.brand.isEmpty ? "Silhouettes" : group.brand) {
                        ForEach(group.models) { model in
                            Button { settings.vehicleModel = model.id } label: {
                                HStack {
                                    Text(model.nom).foregroundStyle(.white)
                                    Spacer()
                                    if settings.vehicleModel == model.id {
                                        Image(systemName: "checkmark").foregroundStyle(Theme.accent)
                                    }
                                }
                                .contentShape(Rectangle())
                            }
                            .accessibilityAddTraits(settings.vehicleModel == model.id ? .isSelected : [])
                        }
                    }
                }
            }
            .overlay {
                if VehicleModel.search(query).isEmpty { ContentUnavailableView.search(text: query) }
            }
        }
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Marque ou modèle")
        .navigationTitle("Garage")
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct VehicleColorPicker: View {
    @EnvironmentObject private var settings: AppSettings

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 12) {
                ForEach(VehicleColor.all) { c in
                    let isSelected = VehicleColor.named(settings.vehicleColorID) == c
                    Button { settings.vehicleColorID = c.id } label: {
                        Circle().fill(Color(uiColor: c.color))
                            .frame(width: 34, height: 34)
                            .overlay(Circle().stroke(isSelected ? Theme.accent : Theme.line, lineWidth: isSelected ? 3 : 1))
                            .padding(3)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(c.name)
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                }
            }
            .padding(.horizontal, 12)
        }
    }
}

/// Voiture choisie, qui tourne doucement. Le doigt la fait pivoter.
struct VehiclePreview: UIViewRepresentable {
    let style: VehicleStyle

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView()
        view.backgroundColor = UIColor(Theme.background)
        view.antialiasingMode = .multisampling4X
        view.allowsCameraControl = true
        let scene = SCNScene()
        VehicleLighting.apply(to: scene)
        let camera = SCNNode()
        camera.camera = SCNCamera()
        camera.camera?.fieldOfView = 26
        camera.position = SCNVector3(0, 2.3, 10)
        camera.look(at: SCNVector3(0, 0.6, 0))
        scene.rootNode.addChildNode(camera)
        let holder = context.coordinator.holder
        // Trois quarts avant au départ, puis un tour en vingt secondes.
        holder.eulerAngles.y = .pi * 0.8
        holder.runAction(.repeatForever(.rotateBy(x: 0, y: .pi * 2, z: 0, duration: 20)))
        scene.rootNode.addChildNode(holder)
        view.scene = scene
        view.pointOfView = camera
        return view
    }

    func updateUIView(_ view: SCNView, context: Context) {
        guard context.coordinator.style != style else { return }
        context.coordinator.style = style
        context.coordinator.holder.childNodes.forEach { $0.removeFromParentNode() }
        context.coordinator.holder.addChildNode(VehicleBuild(style: style).root)
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    final class Coordinator {
        let holder = SCNNode()
        var style: VehicleStyle?
    }
}
