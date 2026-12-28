import SwiftUI

/// Personnes prévenues au départ et à l'arrivée : les ajouter, les inviter, vérifier que leur téléphone sonne.
struct AlertContactsView: View {
    @EnvironmentObject private var alerts: TripAlertService
    @EnvironmentObject private var settings: AppSettings
    @State private var newName = ""
    @State private var testing: UUID?
    @State private var result: String?

    var body: some View {
        Form {
            ForEach(alerts.contacts) { contact in
                Section {
                    Toggle(isOn: Binding(get: { contact.isActive }, set: { alerts.setActive($0, for: contact) })) {
                        Text(contact.name).font(.headline)
                    }
                    ShareLink(item: AppConfig.alertInvitationURL(contact.invitation(from: settings.driverName)),
                              message: Text("Avec ce lien, ton téléphone te préviendra quand je prends la route et quand j'arrive.")) {
                        Label("Envoyer l'invitation", systemImage: "square.and.arrow.up")
                    }
                    Button { test(contact) } label: {
                        HStack {
                            Label("Faire sonner son téléphone", systemImage: "bell")
                            Spacer()
                            if testing == contact.id { ProgressView() }
                        }
                    }
                    .disabled(testing != nil)
                    Button(role: .destructive) { alerts.remove(contact) } label: {
                        Label("Retirer \(contact.name)", systemImage: "trash")
                    }
                }
            }

            Section {
                TextField("Prénom (ex. Maman)", text: $newName)
                    .submitLabel(.done)
                    .onSubmit(add)
                Button("Ajouter", action: add)
                    .disabled(newName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            } header: {
                Text("Ajouter une personne")
            } footer: {
                Text("La personne ouvre l'invitation et touche « Me prévenir ». Elle n'a rien à installer et ne crée pas de compte. Sur iPhone, elle ajoute d'abord la page à son écran d'accueil.")
            }

            Section {
                Toggle("Dire où je vais", isOn: $settings.tellsDestination)
            } footer: {
                Text("Le départ part quand la voiture roule vraiment, pendant un guidage. L'arrivée part à destination. Les messages sont chiffrés : seule la personne invitée peut les lire.")
            }
        }
        .navigationTitle("Prévenir mes proches")
        .navigationBarTitleDisplayMode(.inline)
        .alert(result ?? "", isPresented: Binding(get: { result != nil }, set: { if !$0 { result = nil } })) {
            Button("OK", role: .cancel) {}
        }
    }

    private func add() {
        alerts.add(name: newName)
        newName = ""
    }

    private func test(_ contact: AlertContact) {
        testing = contact.id
        Task {
            switch await alerts.sendTrial(to: contact, driver: settings.driverName) {
            case .delivered: result = "Message remis. Demandez à \(contact.name) si son téléphone a sonné."
            case .waiting: result = "Pas de réseau : le message partira dès que possible."
            case .notLinked: result = "\(contact.name) n'a pas encore relié son téléphone. Envoyez-lui l'invitation."
            }
            testing = nil
        }
    }
}
