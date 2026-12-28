import XCTest
@testable import AZZDrive

final class TripAlertTests: XCTestCase {
    /// Fait vivre `count` positions à une seconde d'écart et rend les événements produits.
    private func drive(_ detector: inout TripAlertDetector, speed: Double, accuracy: Double = 5, from start: TimeInterval, count: Int) -> [TripAlertDetector.Event] {
        (0..<count).compactMap { detector.update(speed: speed, accuracy: accuracy, time: start + Double($0)) }
    }

    func testDepartureNeedsARealMove() {
        var detector = TripAlertDetector()
        XCTAssertEqual(drive(&detector, speed: 1.5, from: 0, count: 60), [], "À pied")
        XCTAssertEqual(drive(&detector, speed: 20, accuracy: 95, from: 60, count: 60), [], "GPS imprécis")
        XCTAssertEqual(drive(&detector, speed: 12, from: 120, count: 3), [])
        XCTAssertEqual(drive(&detector, speed: 0, from: 123, count: 1), [], "Le compte repart de zéro")
        XCTAssertEqual(drive(&detector, speed: 12, from: 124, count: 60), [.departure], "Annoncé une seule fois")
        XCTAssertTrue(detector.isOnTrip)
    }

    func testRedLightIsNotTheEnd() {
        var detector = TripAlertDetector()
        _ = drive(&detector, speed: 12, from: 0, count: 10)
        XCTAssertEqual(drive(&detector, speed: 0, from: 10, count: 200), [])
        XCTAssertEqual(drive(&detector, speed: 12, from: 210, count: 10), [])
        XCTAssertEqual(drive(&detector, speed: 0, from: 220, count: 200), [], "Deux feux rouges ne s'additionnent pas")
        XCTAssertTrue(detector.finish())
    }

    func testLongStopThenNewDeparture() {
        var detector = TripAlertDetector()
        _ = drive(&detector, speed: 12, from: 0, count: 10)
        XCTAssertEqual(drive(&detector, speed: 0, from: 10, count: 300), [.stopped(since: 10)])
        XCTAssertFalse(detector.finish(), "La fin est déjà annoncée")
        XCTAssertEqual(drive(&detector, speed: 12, from: 400, count: 10), [.departure])
    }

    func testNothingToEndWithoutDeparture() {
        var detector = TripAlertDetector()
        XCTAssertFalse(detector.finish())
    }

    func testMessages() {
        let time = Date(timeIntervalSince1970: 1_798_440_300)   // 28/12/2026, 06:45 UTC
        XCTAssertEqual(AlertMessage.clock(time, in: TimeZone(secondsFromGMT: 0)!), "06:45")
        let at = AlertMessage.clock(time), later = AlertMessage.clock(time + 1200)
        let full = AlertMessage.departure(driver: "Zoé", at: time, destination: "Mons", arrival: time + 1200, follow: "https://x")
        XCTAssertEqual(full.titre, "Zoé prend la route")
        XCTAssertEqual(full.texte, "Départ à \(at) vers Mons. Arrivée prévue à \(later). Touchez pour suivre le trajet.")
        XCTAssertEqual(full.t, 1_798_440_300_000)
        let short = AlertMessage.departure(driver: "", at: time, destination: nil, arrival: nil, follow: nil)
        XCTAssertEqual(short.titre, "Votre proche prend la route")
        XCTAssertEqual(short.texte, "Départ à \(at).")
        XCTAssertEqual(AlertMessage.end(.arrived, driver: "Zoé", at: time, destination: "Mons").texte, "Arrivée à \(at) · Mons.")
        XCTAssertEqual(AlertMessage.end(.stopped, driver: "Zoé", at: time, destination: "Mons").titre, "Zoé est à l'arrêt")
    }

    /// La page `proche.html` accepte « azz-<canal>.<prénom> » : même forme que l'application web.
    func testInvitationReadableByWebPage() throws {
        let contact = AlertContact.new(name: "Maman")
        XCTAssertNotEqual(contact.channel, AlertContact.new(name: "Maman").channel)
        for driver in ["Zoé", "", String(repeating: "é", count: 60)] {
            let invitation = contact.invitation(from: driver)
            XCTAssertNotNil(invitation.range(of: "^azz-[A-Za-z0-9]{12,40}\\.[A-Za-z0-9_-]{1,120}$", options: .regularExpression), invitation)
        }
        let name = try XCTUnwrap(contact.invitation(from: "Zoé").split(separator: ".").last)
        XCTAssertEqual(Base64URL.decode(String(name)).map { String(decoding: $0, as: UTF8.self) }, "Zoé")
    }
}
