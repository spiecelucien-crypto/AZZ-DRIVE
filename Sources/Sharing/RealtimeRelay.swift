import Foundation

/// Connexion à un relais MQTT par WebSocket sécurisé. Elle se rétablit seule après une coupure
/// (tunnel, changement de réseau) et garde le dernier message « à conserver » de chaque sujet
/// pour le renvoyer dès le retour du réseau.
@MainActor
final class RealtimeRelay {
    let url: URL
    private(set) var isConnected = false
    var onConnect: (() -> Void)?
    var onMessage: ((_ topic: String, _ payload: Data) -> Void)?

    private static let keepAlive: UInt16 = 30
    private let session: URLSession
    private var socket: URLSessionWebSocketTask?
    private var loop: Task<Void, Never>?
    private var heartbeat: Task<Void, Never>?
    private var filters: [String] = []
    private var retained: [String: Data] = [:]
    private var closing = false

    init(url: URL) {
        self.url = url
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 60
        configuration.waitsForConnectivity = true
        session = URLSession(configuration: configuration)
    }

    func start(subscribing filters: [String]) {
        self.filters = filters
        closing = false
        guard loop == nil else { return }
        loop = Task { [weak self] in
            var delay: UInt64 = 1
            while !Task.isCancelled {
                let wasUp = await self?.runOnce() ?? false
                guard let self, !self.closing, !Task.isCancelled else { return }
                delay = wasUp ? 1 : min(30, delay * 2)
                try? await Task.sleep(nanoseconds: delay * 1_000_000_000)
            }
        }
    }

    func publish(_ payload: Data, to topic: String, retain: Bool) async {
        if retain { retained[topic] = payload.isEmpty ? nil : payload }
        guard isConnected, let socket else { return }
        try? await socket.send(.data(MQTT.publish(topic: topic, payload: payload, retain: retain)))
    }

    /// Ferme proprement, une fois les derniers envois partis.
    func stop() async {
        closing = true
        if isConnected { try? await socket?.send(.data(MQTT.disconnect)) }
        loop?.cancel()
        loop = nil
        hangUp()
        session.finishTasksAndInvalidate()
    }

    private func hangUp() {
        heartbeat?.cancel()
        heartbeat = nil
        isConnected = false
        socket?.cancel(with: .normalClosure, reason: nil)
        socket = nil
    }

    /// Une connexion, du début à la coupure. Renvoie vrai si le relais avait répondu.
    private func runOnce() async -> Bool {
        let socket = session.webSocketTask(with: url, protocols: ["mqtt"])
        self.socket = socket
        socket.resume()
        var reader = MQTT.Reader()
        var wasUp = false
        do {
            let id = "azz_" + UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(10).lowercased()
            try await socket.send(.data(MQTT.connect(clientID: id, keepAlive: Self.keepAlive)))
            while !Task.isCancelled {
                guard case .data(let data) = try await socket.receive(), let packets = reader.append(data) else { break }
                for packet in packets {
                    switch packet {
                    case .connack(0):
                        wasUp = true
                        try await connected(socket)
                    case .connack:
                        throw URLError(.userAuthenticationRequired)
                    case .publish(let topic, let payload):
                        onMessage?(topic, payload)
                    case .pong, .other:
                        break
                    }
                }
            }
        } catch {
            // Coupure : la boucle de `start` rappelle le relais.
        }
        if self.socket === socket { hangUp() }
        return wasUp
    }

    private func connected(_ socket: URLSessionWebSocketTask) async throws {
        isConnected = true
        if !filters.isEmpty { try await socket.send(.data(MQTT.subscribe(filters, id: 1))) }
        for (topic, payload) in retained {
            try await socket.send(.data(MQTT.publish(topic: topic, payload: payload, retain: true)))
        }
        heartbeat = Task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: UInt64(Self.keepAlive) * 700_000_000)
                guard !Task.isCancelled else { return }
                do { try await socket.send(.data(MQTT.ping)) } catch { return }
            }
        }
        onConnect?()
    }
}
