import Foundation
import UIKit

/// Prévient les proches choisis au départ et à l'arrivée, sans rien toucher.
/// Le message part en notification par le relais d'AZZ DRIVE (dossier `relais/`), chiffré avant l'envoi.
/// Sans réseau, il attend sur le téléphone et repart tout seul pendant deux heures.
@MainActor
final class TripAlertService: ObservableObject {
    enum Delivery { case delivered, waiting, notLinked }

    /// Où va le conducteur, au moment d'écrire le message.
    struct Trip {
        var destination: String?
        var arrival: Date?
        var follow: URL?
    }

    @Published private(set) var contacts: [AlertContact] {
        didSet { defaults.set(try? JSONEncoder().encode(contacts), forKey: "alertContacts") }
    }

    /// Résultat à dire au conducteur, de vive voix.
    var onReport: ((String) -> Void)?

    private struct Pending: Codable, Equatable {
        var address: String
        var sealed: String
        var date: Date
    }

    private let defaults: UserDefaults
    private let relay: URL
    private var detector = TripAlertDetector()
    private var retryTask: Task<Void, Never>?
    private var pending: [Pending] {
        didSet { defaults.set(try? JSONEncoder().encode(pending), forKey: "alertPending") }
    }

    init(defaults: UserDefaults = .standard, relay: URL = AppConfig.alertRelayURL) {
        self.defaults = defaults
        self.relay = relay
        contacts = Self.read([AlertContact].self, "alertContacts", in: defaults) ?? []
        pending = Self.read([Pending].self, "alertPending", in: defaults) ?? []
        if !pending.isEmpty { scheduleRetry(after: 2) }
    }

    private static func read<T: Decodable>(_ type: T.Type, _ key: String, in defaults: UserDefaults) -> T? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(type, from: $0) }
    }

    var active: [AlertContact] { contacts.filter(\.isActive) }

    // MARK: Contacts

    func add(name: String) {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if !name.isEmpty { contacts.append(.new(name: name)) }
    }

    func remove(_ contact: AlertContact) { contacts.removeAll { $0.id == contact.id } }

    func setActive(_ isActive: Bool, for contact: AlertContact) {
        guard let i = contacts.firstIndex(where: { $0.id == contact.id }) else { return }
        contacts[i].isActive = isActive
    }

    func sendTrial(to contact: AlertContact, driver: String) async -> Delivery {
        await send(.trial(driver: driver, at: .now), to: contact)
    }

    // MARK: Trajet

    /// Appelé à chaque vraie position pendant le guidage (jamais en conduite simulée).
    func update(speed: Double, accuracy: Double, time: TimeInterval, driver: String, trip: () -> Trip) {
        // Personne à prévenir : on n'observe rien. Un trajet déjà annoncé va jusqu'au bout.
        guard detector.isOnTrip || !active.isEmpty else { return }
        switch detector.update(speed: speed, accuracy: accuracy, time: time) {
        case .departure:
            let details = trip()
            notify(.departure(driver: driver, at: .now, destination: details.destination, arrival: details.arrival,
                              follow: details.follow?.absoluteString), done: "Départ annoncé à")
        case .stopped(let since):
            notify(.end(.stopped, driver: driver, at: .now.addingTimeInterval(since - time), destination: nil),
                   done: "Arrêt annoncé à")
        case nil:
            break
        }
    }

    func finish(arrived: Bool, driver: String, destination: String?) {
        guard detector.finish() else { return }
        notify(.end(arrived ? .arrived : .guidanceOff, driver: driver, at: .now, destination: destination),
               done: arrived ? "Arrivée annoncée à" : "Fin du guidage annoncée à")
    }

    private func notify(_ message: AlertMessage, done: String) {
        let contacts = active
        guard !contacts.isEmpty else { return }
        // À l'arrivée, iOS peut endormir l'app : on lui demande le temps d'envoyer.
        var background = UIBackgroundTaskIdentifier.invalid
        let release = {
            guard background != .invalid else { return }
            UIApplication.shared.endBackgroundTask(background)
            background = .invalid
        }
        background = UIApplication.shared.beginBackgroundTask(expirationHandler: release)
        Task {
            var names: [Delivery: [String]] = [:]
            for contact in contacts {
                let delivery = await send(message, to: contact)
                names[delivery, default: []].append(contact.name)
            }
            if let names = names[.delivered] {
                onReport?("\(done) \(names.formatted(.list(type: .and).locale(Locale(identifier: "fr_BE")))).")
            } else if names[.waiting] != nil {
                onReport?("Pas de réseau : vos proches seront prévenus dès que possible.")
            }
            release()
        }
    }

    // MARK: Envoi

    private func send(_ message: AlertMessage, to contact: AlertContact) async -> Delivery {
        let channel = AlertChannel(contact.channel)
        guard let sealed = try? channel.seal(message) else { return .notLinked }
        let item = Pending(address: channel.address, sealed: sealed, date: .now)
        let result = await post(item)
        if result == .waiting {
            pending = Array((pending + [item]).suffix(30))
            scheduleRetry(after: 30)
        }
        return result
    }

    private struct Answer: Decodable { var recus: Int; var relies: Int }

    private func post(_ item: Pending) async -> Delivery {
        var request = URLRequest(url: relay.appendingPathComponent("c").appendingPathComponent(item.address), timeoutInterval: 15)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        // Le relais n'accepte que les messages venus d'AZZ DRIVE.
        request.setValue(AppConfig.webOrigin, forHTTPHeaderField: "Origin")
        request.httpBody = try? JSONEncoder().encode(["m": item.sealed])
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              let status = (response as? HTTPURLResponse)?.statusCode else { return .waiting }
        guard status == 200, let answer = try? JSONDecoder().decode(Answer.self, from: data) else {
            return status >= 500 || status == 429 ? .waiting : .notLinked
        }
        if answer.recus > 0 { return .delivered }
        return answer.relies > 0 ? .waiting : .notLinked
    }

    private func scheduleRetry(after seconds: UInt64) {
        guard retryTask == nil else { return }
        retryTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: seconds * 1_000_000_000)
            await self?.retry()
        }
    }

    /// Le message porte l'heure du départ ou de l'arrivée : après deux heures, il n'apprend plus rien.
    private func retry() async {
        for item in pending {
            if Date.now.timeIntervalSince(item.date) < 7200 {
                let delivery = await post(item)
                if delivery == .waiting { continue }
            }
            pending.removeAll { $0 == item }
        }
        retryTask = nil
        if !pending.isEmpty { scheduleRetry(after: 60) }
    }
}
