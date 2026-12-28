import XCTest
@testable import AZZDrive

/// Messages du suivi en direct : ils doivent rester lisibles par l'application web.
final class TripShareTests: XCTestCase {
    private func hex(_ d: Data) -> String { d.map { String(format: "%02x", $0) }.joined() }
    private func data(_ hex: String) -> Data {
        var bytes: [UInt8] = [], rest = Substring(hex)
        while let b = UInt8(rest.prefix(2), radix: 16) { bytes.append(b); rest = rest.dropFirst(2) }
        return Data(bytes)
    }

    // Valeurs attendues produites par mqtt-packet, la bibliothèque de l'application web.
    func testMQTTPacketsMatchReferenceLibrary() {
        XCTAssertEqual(hex(MQTT.connect(clientID: "azz_1", keepAlive: 30)), "101100044d5154540402001e0005617a7a5f31")
        XCTAssertEqual(hex(MQTT.subscribe(["a/+", "b"], id: 1)), "820c00010003612f2b0000016200")
        XCTAssertEqual(hex(MQTT.publish(topic: "a/b", payload: Data("hé".utf8), retain: true)), "31080003612f6268c3a9")
        let long = MQTT.publish(topic: "a/b", payload: Data(repeating: 0x78, count: 300), retain: false)
        XCTAssertEqual(long.count, 308)
        XCTAssertEqual(hex(long.prefix(8)), "30b1020003612f62")
    }

    func testReaderHandlesSplitAndGroupedPackets() {
        let stream = data("20020000") + MQTT.publish(topic: "a/b", payload: Data(repeating: 1, count: 200), retain: false)
            + data("d000") + data("32080003612f6200077a")
        let expected: [MQTT.Packet] = [.connack(0), .publish(topic: "a/b", payload: Data(repeating: 1, count: 200)), .pong,
                                       .publish(topic: "a/b", payload: Data("z".utf8))]
        var whole = MQTT.Reader()
        XCTAssertEqual(whole.append(stream), expected)
        var split = MQTT.Reader()
        XCTAssertEqual(stream.flatMap { split.append(Data([$0])) ?? [] }, expected)
        var broken = MQTT.Reader()
        XCTAssertNil(broken.append(data("30ffffffffff01")), "Longueur impossible : la connexion est à refaire")
    }

    func testTopicFilter() {
        XCTAssertTrue(MQTT.matches("s/viewer/+", "s/viewer/abc"))
        XCTAssertFalse(MQTT.matches("s/viewer/+", "s/viewer/abc/d"))
        XCTAssertFalse(MQTT.matches("s/viewer/+", "s/react"))
    }

    /// Même résultat que `encodePolyline` dans `windows/js/geo.js`.
    func testPolylineMatchesWebApp() {
        let points = [(50.45, 3.95), (50.45111, 3.95123), (50.4523, 3.9499)].map { GeoPoint(latitude: $0.0, longitude: $0.1) }
        XCTAssertEqual(Polyline.encode(points), "oo|rHonbW}EuFmFhG")
    }

    func testMessagesUseWebFieldNames() throws {
        let position = TripPosition(point: GeoPoint(latitude: 50.4541234567, longitude: 3.9523456789), heading: 89.6, speed: 13.9,
                                    remainingDistance: 1200.4, remainingTime: 90, nowMs: 1_000)
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(position)) as? [String: Any])
        XCTAssertEqual(json["c"] as? [Double], [3.952346, 50.454123])
        XCTAssertEqual(json["h"] as? Int, 90)
        XCTAssertEqual(json["v"] as? Int, 50)
        XCTAssertEqual(json["remT"] as? Int, 90)
        XCTAssertEqual(json["eta"] as? Int, 91_000)
        XCTAssertEqual(json["status"] as? String, "en route")

        // Le mot de la fin ne contient ni trajet, ni destination, ni position.
        var end = TripInfo(name: "Alex", status: .arrive)
        end.t = 5
        let last = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(end)) as? [String: Any])
        XCTAssertEqual(Set(last.keys), ["name", "status", "t"])
        XCTAssertEqual(last["status"] as? String, "arrivé")
    }

    func testReactionIsTrimmedAndLimited() {
        let r = TripReaction(TripReactionMessage(name: " ", text: " " + String(repeating: "a", count: 200)), nowMs: 1)
        XCTAssertEqual(r?.from, "Un proche")
        XCTAssertEqual(r?.text.count, 80)
        XCTAssertNil(TripReaction(TripReactionMessage(name: "Léa", text: "  "), nowMs: 1))
    }

    func testBase64URLRoundTrip() {
        let bytes = Data((0..<16).map { UInt8($0) })
        XCTAssertEqual(Base64URL.encode(bytes), "AAECAwQFBgcICQoLDA0ODw")
        XCTAssertEqual(Base64URL.decode("AAECAwQFBgcICQoLDA0ODw"), bytes)
    }

    func testThrottle() {
        var th = ShareThrottle(minInterval: 2, maxInterval: 5, distanceTrigger: 25)
        let a = GeoPoint(latitude: 51, longitude: 4), far = Geo.destination(from: a, bearing: 0, distance: 40)
        XCTAssertTrue(th.shouldPublish(point: a, time: 0))
        XCTAssertFalse(th.shouldPublish(point: far, time: 1), "Jamais deux envois en moins de 2 s")
        XCTAssertTrue(th.shouldPublish(point: far, time: 2.5))
        XCTAssertFalse(th.shouldPublish(point: far, time: 6), "À l'arrêt, un envoi toutes les 5 s suffit")
        XCTAssertTrue(th.shouldPublish(point: far, time: 7.5))
    }

    func testRecentPlacesKeepOneEntryPerPlace() {
        let a = GeoPoint(latitude: 50.45, longitude: 3.95)
        let mons = SavedPlace(name: "Grand-Place", detail: "Mons", point: a)
        let same = SavedPlace(name: "Grand-Place de Mons", detail: "Mons", point: Geo.destination(from: a, bearing: 90, distance: 20))
        XCTAssertEqual(SavedPlace.adding(same, to: [mons]), [same])
        var list: [SavedPlace] = []
        for i in 0..<12 {
            list = SavedPlace.adding(SavedPlace(name: "\(i)", detail: "", point: Geo.destination(from: a, bearing: 0, distance: Double(i) * 500)), to: list)
        }
        XCTAssertEqual(list.map(\.name), ["11", "10", "9", "8", "7", "6", "5", "4"])
    }
}
