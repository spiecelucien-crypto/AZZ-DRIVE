import Foundation
import Combine

/// Apparence de la carte pendant la conduite.
enum MapStyle: String, CaseIterable, Identifiable {
    /// Plan sombre, relief et bâtiments en 3D : lisible de nuit, très fluide.
    case nuit
    case jour
    /// Vue satellite en relief (Flyover dans les grandes villes) : la plus réaliste, plus gourmande en données.
    case satellite3D

    var id: String { rawValue }
    var displayName: String {
        switch self {
        case .nuit: return "Nuit"
        case .jour: return "Jour"
        case .satellite3D: return "Satellite 3D"
        }
    }
}

/// Préférences de l'utilisateur, enregistrées dans UserDefaults.
@MainActor
final class AppSettings: ObservableObject {
    private let defaults = UserDefaults.standard

    /// Identifiant du modèle dans le catalogue (`VehicleModel`).
    @Published var vehicleModel: String { didSet { defaults.set(vehicleModel, forKey: "vehicleModel") } }
    @Published var vehicleColorID: String { didSet { defaults.set(vehicleColorID, forKey: "vehicleColor") } }
    /// Conduite simulée le long de l'itinéraire (démo, simulateur, tests).
    @Published var simulateDrive: Bool { didSet { defaults.set(simulateDrive, forKey: "simulateDrive") } }
    @Published var simulationSpeed: Double { didSet { defaults.set(simulationSpeed, forKey: "simulationSpeed") } }
    @Published var avoidTolls: Bool { didSet { defaults.set(avoidTolls, forKey: "avoidTolls") } }
    @Published var avoidHighways: Bool { didSet { defaults.set(avoidHighways, forKey: "avoidHighways") } }
    @Published var voiceMuted: Bool { didSet { defaults.set(voiceMuted, forKey: "voiceMuted") } }
    @Published var driverName: String { didSet { defaults.set(driverName, forKey: "driverName") } }
    /// Écrire la destination et l'heure prévue dans l'avis de départ envoyé aux proches.
    @Published var tellsDestination: Bool { didSet { defaults.set(tellsDestination, forKey: "tellsDestination") } }
    @Published var mapStyle: MapStyle { didSet { defaults.set(mapStyle.rawValue, forKey: "mapStyle") } }
    @Published var cameraMode: CameraRig.Mode { didSet { defaults.set(cameraMode.rawValue, forKey: "cameraMode") } }
    @Published var showSpeedLimits: Bool { didSet { defaults.set(showSpeedLimits, forKey: "showSpeedLimits") } }

    /// Dernières destinations, la plus récente d'abord. Elles restent sur le téléphone.
    @Published private(set) var recents: [SavedPlace] {
        didSet { defaults.set(try? JSONEncoder().encode(recents), forKey: "recents") }
    }

    func remember(_ place: SavedPlace) { recents = SavedPlace.adding(place, to: recents) }
    func forget(_ place: SavedPlace) { recents.removeAll { $0 == place } }

    init() {
        recents = defaults.data(forKey: "recents").flatMap { try? JSONDecoder().decode([SavedPlace].self, from: $0) } ?? []
        vehicleModel = defaults.string(forKey: "vehicleModel") ?? VehicleStyle.default.modelID
        vehicleColorID = defaults.string(forKey: "vehicleColor") ?? "noir"
        #if targetEnvironment(simulator)
        simulateDrive = defaults.object(forKey: "simulateDrive") as? Bool ?? true
        #else
        simulateDrive = defaults.object(forKey: "simulateDrive") as? Bool ?? false
        #endif
        simulationSpeed = defaults.object(forKey: "simulationSpeed") as? Double ?? 1
        avoidTolls = defaults.bool(forKey: "avoidTolls")
        avoidHighways = defaults.bool(forKey: "avoidHighways")
        voiceMuted = defaults.bool(forKey: "voiceMuted")
        driverName = defaults.string(forKey: "driverName") ?? ""
        tellsDestination = defaults.object(forKey: "tellsDestination") as? Bool ?? true
        mapStyle = MapStyle(rawValue: defaults.string(forKey: "mapStyle") ?? "") ?? .nuit
        cameraMode = CameraRig.Mode(rawValue: defaults.string(forKey: "cameraMode") ?? "") ?? .chase
        showSpeedLimits = defaults.object(forKey: "showSpeedLimits") as? Bool ?? true
    }

    var vehicleStyle: VehicleStyle { VehicleStyle(modelID: vehicleModel, colorID: vehicleColorID) }
    var routeOptions: RouteOptions { RouteOptions(avoidTolls: avoidTolls, avoidHighways: avoidHighways) }
}
