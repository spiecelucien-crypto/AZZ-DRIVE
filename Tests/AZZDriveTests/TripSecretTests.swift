import XCTest
@testable import AZZDrive

/// Valeurs attendues produites par `windows/js/cle.js` : l'iPhone et le web se lisent l'un l'autre.
final class TripSecretTests: XCTestCase {
    private let secret = TripSecret(bytes: Data((0..<16).map { UInt8($0) }))
    private struct Message: Codable, Equatable { var name: String; var t: Int }

    func testTopicMatchesWebApp() {
        XCTAssertEqual(secret.text, "AAECAwQFBgcICQoLDA0ODw")
        XCTAssertEqual(secret.topic, "ef7cbad9cded0f5d82782989")
    }

    func testOpensMessageSealedByWebApp() {
        let payload = Data(#"{"x":"AQIDBAUGBwgJCgsMXvW-V5QYbHW2DHco7DuwRCXCkEw50pjgOmGJa5YORBujzPqkAg"}"#.utf8)
        XCTAssertEqual(secret.open(Message.self, from: payload), Message(name: "Test", t: 1))
        XCTAssertNil(TripSecret().open(Message.self, from: payload), "Illisible avec un autre secret")
    }

    func testRoundTripAndLink() throws {
        let mine = TripSecret()
        XCTAssertEqual(mine.text.count, 22)
        XCTAssertNotEqual(mine.text, TripSecret().text)
        let message = Message(name: "Zoé", t: 2)
        XCTAssertEqual(mine.open(Message.self, from: try mine.seal(message)), message)
        XCTAssertEqual(AppConfig.followPageURL(secret: "abc").absoluteString, "https://vitrioweb.be/azz-drive/app/suivre.html#abc")
    }

    /// Essai complet par les vrais relais publics, avec un secret jetable et un message sans donnée personnelle.
    /// Comme l'application, l'essai les utilise tous à la fois : un seul en service suffit.
    /// Lancé seulement quand AZZ_RELAIS=1 (voir `.github/workflows/ios-build.yml`) : il dépend d'Internet.
    @MainActor
    func testRealRelay() async throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["AZZ_RELAIS"] == "1")
        let trip = TripSecret(), topic = "azzdrive/v1/suivi/\(trip.topic)/info"
        let senders = AppConfig.relayURLs.map { RealtimeRelay(url: $0) }
        let receivers = AppConfig.relayURLs.map { RealtimeRelay(url: $0) }
        let received = expectation(description: "message reçu")
        received.assertForOverFulfill = false
        let message = Message(name: "Essai", t: 3)
        for (sender, receiver) in zip(senders, receivers) {
            // Envoyé avant la connexion : le relais doit le recevoir dès qu'elle est établie, et le garder.
            await sender.publish(try trip.seal(message), to: topic, retain: true)
            sender.start(subscribing: [])
            receiver.onMessage = { t, payload in
                if t == topic, trip.open(Message.self, from: payload) == message { received.fulfill() }
            }
            receiver.start(subscribing: [topic])
        }
        await fulfillment(of: [received], timeout: 40)
        for (sender, receiver) in zip(senders, receivers) {
            await sender.publish(Data(), to: topic, retain: true)
            await sender.stop()
            await receiver.stop()
        }
    }
}

/// Avis de départ et d'arrivée : valeurs attendues produites par `windows/js/canal.js`.
final class AlertChannelTests: XCTestCase {
    private let channelName = "azz-abcdefghjkmnpqrstuvw"

    func testMatchesWebApp() throws {
        let channel = AlertChannel(channelName)
        XCTAssertEqual(channel.address, "386b5256d7383061d3e47249f4c63f4ae1611d58")
        let sealed = "G1KjoJ7_YuN5hSj0TxG3GM1BLsF3zySPPUgcIr-lNvjfuNUQb3GR2xMLlJHpoa6hQ-1aMqwmkZwsHeX5EVcs4z1U8zUATNqDhU5ysFnjZHjyy2yDKBqzB3hQ6PVtInag2S5fM2et25xa"
        XCTAssertEqual(channel.open(sealed), AlertMessage(titre: "Zoé prend la route", texte: "Départ à 08:05.", lien: nil, t: 5))
        XCTAssertNil(AlertChannel("azz-autre").open(sealed), "Illisible avec un autre canal")
        let message = AlertMessage(titre: "A", texte: "B", lien: "https://x", t: 1)
        XCTAssertEqual(channel.open(try channel.seal(message)), message)
    }

    /// Vrai relais, canal jetable que personne n'écoute : il doit répondre « téléphone pas encore relié ».
    @MainActor
    func testRealAlertRelay() async throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["AZZ_RELAIS"] == "1")
        let defaults = try XCTUnwrap(UserDefaults(suiteName: "essai-avis"))
        defer { defaults.removePersistentDomain(forName: "essai-avis") }
        let service = TripAlertService(defaults: defaults)
        service.add(name: "Essai")
        let contact = try XCTUnwrap(service.contacts.first)
        let delivery = await service.sendTrial(to: contact, driver: "Essai")
        XCTAssertEqual(delivery, .notLinked)
        XCTAssertEqual(TripAlertService(defaults: defaults).contacts, service.contacts, "Les proches restent enregistrés")
    }
}
