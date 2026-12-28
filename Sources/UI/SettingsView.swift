import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var settings: AppSettings
    @EnvironmentObject private var spotify: SpotifyController
    @EnvironmentObject private var alerts: TripAlertService
    @Environment(\.dismiss) private var dismiss
    /// `-AZZGarage` : garage ouvert d'office pour les captures automatiques.
    @State private var showGarage = ProcessInfo.processInfo.arguments.contains("-AZZGarage")

    var body: some View {
        NavigationStack {
            Form {
                Section("Mon véhicule") {
                    VehiclePreview(style: settings.vehicleStyle)
                        .frame(height: 190)
                        .listRowInsets(EdgeInsets())
                    NavigationLink {
                        GarageView()
                    } label: {
                        LabeledContent("Modèle", value: VehicleModel.named(settings.vehicleModel).displayName)
                    }
                    VehicleColorPicker()
                }

                Section {
                    Picker("Carte", selection: $settings.mapStyle) {
                        ForEach(MapStyle.allCases) { Text($0.displayName).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    Picker("Vue en conduite", selection: $settings.cameraMode) {
                        Text("Derrière la voiture").tag(CameraRig.Mode.chase)
                        Text("Vue d'ensemble").tag(CameraRig.Mode.overview)
                    }
                    Toggle("Limitations de vitesse", isOn: $settings.showSpeedLimits)
                } header: {
                    Text("Affichage")
                } footer: {
                    Text("Satellite 3D : relief et bâtiments photographiés (Flyover) dans les villes couvertes par Apple, plus gourmand en données. Limitations : OpenStreetMap, à titre indicatif ; la signalisation fait foi.")
                }

                Section("Mes proches") {
                    TextField("Votre prénom", text: $settings.driverName)
                        .textContentType(.givenName)
                    NavigationLink {
                        AlertContactsView()
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Prévenir au départ et à l'arrivée")
                            Text(alerts.active.isEmpty ? "Personne pour le moment" : alerts.active.map(\.name).joined(separator: ", "))
                                .font(.caption).foregroundStyle(Theme.muted)
                        }
                    }
                }

                Section("Itinéraire") {
                    Toggle("Éviter les péages", isOn: $settings.avoidTolls)
                    Toggle("Éviter les autoroutes", isOn: $settings.avoidHighways)
                }

                Section {
                    Toggle("Conduite simulée", isOn: $settings.simulateDrive)
                    if settings.simulateDrive {
                        Picker("Vitesse de simulation", selection: $settings.simulationSpeed) {
                            Text("×1").tag(1.0); Text("×2").tag(2.0); Text("×4").tag(4.0); Text("×8").tag(8.0)
                        }
                        .pickerStyle(.segmented)
                    }
                } header: {
                    Text("Test")
                } footer: {
                    Text("Le véhicule parcourt l'itinéraire tout seul : idéal sur simulateur ou pour vérifier le guidage sans conduire.")
                }

                Section("Voix") {
                    Toggle("Couper les annonces vocales", isOn: $settings.voiceMuted)
                }

                if spotify.isAvailable {
                    Section {
                        if spotify.isConnected {
                            Label("Compte connecté", systemImage: "checkmark.circle.fill").foregroundStyle(Theme.green)
                            Button("Déconnecter Spotify", role: .destructive) { spotify.disconnect() }
                        } else {
                            Button("Connecter Spotify") { spotify.connect() }
                        }
                    } header: {
                        Text("Spotify")
                    } footer: {
                        Text("Le contrôle de la lecture demande un compte Spotify Premium.")
                    }
                }
            }
            .navigationTitle("Réglages")
            .navigationDestination(isPresented: $showGarage) { GarageView() }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("OK") { dismiss() } } }
        }
    }
}
