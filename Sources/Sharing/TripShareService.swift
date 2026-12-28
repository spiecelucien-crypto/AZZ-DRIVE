import Foundation
import QuartzCore
import UIKit

/// Partage du trajet en direct avec les proches.
///
/// - Même protocole que l'application web : le proche ouvre la même page « Suivre le trajet »,
///   sans rien installer, que le trajet vienne de l'iPhone ou du web.
/// - Tout est chiffré avec le secret du lien (`TripSecret`) avant de quitter le téléphone.
/// - Deux relais publics à la fois : le suivi continue si l'un des deux tombe en panne.
/// - À l'arrivée, il ne reste sur les relais que le mot de la fin : ni trajet, ni position.
@MainActor
final class TripShareService: ObservableObject {
    @Published private(set) var isSharing = false
    @Published private(set) var shareURL: URL?
    @Published private(set) var latestReaction: TripReaction?
    @Published private(set) var reactionCount = 0
    /// Proches qui ont la page de suivi ouverte en ce moment.
    @Published private(set) var viewers: [TripViewer] = []

    /// Petit mot reçu d'un proche : lu à voix haute, le conducteur ne quitte pas la route des yeux.
    var onReaction: ((TripReaction) -> Void)?

    private struct Trip {
        let secret = TripSecret()
        var info: TripInfo
        var routeID: UUID
        var throttle = ShareThrottle()
        var viewers: [String: TripViewer] = [:]
        var base: String { "azzdrive/v1/suivi/\(secret.topic)" }
    }

    private let relayURLs: [URL]
    private var trip: Trip?
    private var relays: [RealtimeRelay] = []
    private var viewersTask: Task<Void, Never>?
    /// Chaque mot arrive par les deux relais : le second exemplaire est ignoré.
    private var receivedReactions: [Data] = []

    init(relayURLs: [URL] = AppConfig.relayURLs) {
        self.relayURLs = relayURLs
    }

    /// Démarre le partage et renvoie le lien à envoyer. Sans réseau, le lien est déjà bon :
    /// le trajet apparaît chez le proche dès que la connexion revient.
    @discardableResult
    func start(route: RoutePlan, destination: TripInfo.Destination?, driver: String, car: TripInfo.Car) -> URL {
        if isSharing, let shareURL { return shareURL }
        var info = TripInfo(name: driver, status: .enRoute)
        info.car = car
        info.dest = destination
        info.startedAt = Self.nowMs()
        let trip = Trip(info: info, routeID: route.id)
        self.trip = trip
        isSharing = true
        reactionCount = 0
        latestReaction = nil
        viewers = []
        receivedReactions = []
        let url = AppConfig.followPageURL(secret: trip.secret.text)
        shareURL = url

        relays = relayURLs.map { RealtimeRelay(url: $0) }
        for relay in relays {
            relay.onMessage = { [weak self] topic, payload in self?.receive(topic: topic, payload: payload) }
            relay.start(subscribing: ["\(trip.base)/viewer/+", "\(trip.base)/react"])
        }
        publish(route: route)
        viewersTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                self?.refreshViewers()
            }
        }
        return url
    }

    /// Appelé à chaque progression ; n'envoie que si le limiteur l'autorise.
    func update(progress: NavigationProgress, route: RoutePlan) {
        guard var trip else { return }
        guard trip.throttle.shouldPublish(point: progress.displayPoint, time: CACurrentMediaTime()) else { return }
        self.trip = trip
        if trip.routeID != route.id { publish(route: route) }
        send(TripPosition(point: progress.displayPoint, heading: progress.heading, speed: progress.speed,
                          remainingDistance: progress.remainingDistance, remainingTime: progress.remainingTime,
                          nowMs: Self.nowMs()),
             to: "pos")
    }

    /// Fin du partage : « arrivé » ou « terminé », puis fermeture des connexions.
    func finish(arrived: Bool) {
        isSharing = false
        shareURL = nil
        viewers = []
        viewersTask?.cancel()
        viewersTask = nil
        guard let trip else { return }
        self.trip = nil
        let relays = self.relays
        self.relays = []
        var end = TripInfo(name: trip.info.name, status: arrived ? .arrive : .termine)
        end.t = Self.nowMs()
        guard let payload = try? trip.secret.seal(end) else { return }

        // iOS peut endormir l'app dès l'arrivée : on lui demande le temps d'envoyer le mot de la fin.
        var background = UIBackgroundTaskIdentifier.invalid
        let release = {
            guard background != .invalid else { return }
            UIApplication.shared.endBackgroundTask(background)
            background = .invalid
        }
        background = UIApplication.shared.beginBackgroundTask(expirationHandler: release)
        Task {
            await withTaskGroup(of: Void.self) { group in
                for relay in relays {
                    group.addTask { @MainActor in
                        relay.onMessage = nil
                        await relay.publish(payload, to: "\(trip.base)/info", retain: true)
                        await relay.publish(Data(), to: "\(trip.base)/pos", retain: true)
                        // Pas de réseau à cet instant : le relais renverra ces deux messages s'il revient vite.
                        for _ in 0..<20 where !relay.isConnected {
                            try? await Task.sleep(nanoseconds: 1_000_000_000)
                        }
                        await relay.stop()
                    }
                }
            }
            release()
        }
    }

    /// Mode démonstration (captures d'écran, présentation) : aucun réseau.
    func startDemo() {
        isSharing = true
        let now = Self.nowMs()
        viewers = [TripViewer(name: "Marie", seenMs: now), TripViewer(name: "Sofia", seenMs: now)]
    }

    func dismissReaction() { latestReaction = nil }

    // MARK: Interne

    private func publish(route: RoutePlan) {
        guard trip != nil else { return }
        trip?.routeID = route.id
        trip?.info.route = Polyline.encode(route.path.simplified(maxPoints: 300))
        trip?.info.length = route.distance.rounded()
        if let info = trip?.info { send(info, to: "info") }
    }

    private func send<T: Encodable>(_ value: T, to name: String) {
        guard let trip, let payload = try? trip.secret.seal(value) else { return }
        for relay in relays {
            Task { await relay.publish(payload, to: "\(trip.base)/\(name)", retain: true) }
        }
    }

    private func receive(topic: String, payload: Data) {
        guard let trip else { return }
        if topic == "\(trip.base)/react" {
            guard !receivedReactions.contains(payload),
                  let message = trip.secret.open(TripReactionMessage.self, from: payload),
                  let reaction = TripReaction(message, nowMs: Self.nowMs()) else { return }
            receivedReactions = receivedReactions.suffix(19) + [payload]
            reactionCount += 1
            latestReaction = reaction
            onReaction?(reaction)
        } else if MQTT.matches("\(trip.base)/viewer/+", topic),
                  let message = trip.secret.open(TripViewerMessage.self, from: payload) {
            let name = (message.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            self.trip?.viewers[String(message.id.prefix(20))] =
                TripViewer(name: name.isEmpty ? "Un proche" : String(name.prefix(24)), seenMs: Self.nowMs())
            refreshViewers()
        }
    }

    private func refreshViewers() {
        guard let trip else { return }
        // La page de suivi donne signe de vie toutes les 25 s.
        let active = TripViewers.active(trip.viewers, nowMs: Self.nowMs(), windowMs: 75_000)
        if active.map(\.name) != viewers.map(\.name) { viewers = active }
    }

    private static func nowMs() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }
}
