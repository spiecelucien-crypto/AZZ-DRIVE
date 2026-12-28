import XCTest

/// Ouvre AZZ DRIVE sur l'écran CarPlay du simulateur, comme un doigt sur l'icône.
/// Lancé par scripts/captures-carplay.sh, qui prend les captures pendant ce temps. Hors de la suite habituelle.
final class OuvreSurLaVoitureTests: XCTestCase {
    @MainActor
    func testOuvreAzzDrive() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = (ProcessInfo.processInfo.environment["AZZ_OPTIONS"] ?? "").split(separator: " ").map(String.init)
        app.launch()
        sleep(4)
        let nom = NSPredicate(format: "label BEGINSWITH 'AZZ DRIVE' OR identifier BEGINSWITH 'AZZ DRIVE'")
        for hote in ["com.apple.CarPlayApp", "com.apple.CarPlay"] {
            let voiture = XCUIApplication(bundleIdentifier: hote)
            print("VOITURE \(hote) état \(voiture.state.rawValue)")
            guard voiture.state == .runningForeground || voiture.state == .runningBackground else { continue }
            print("VOITURE écran\n\(voiture.debugDescription)")
            let icones = voiture.descendants(matching: .any).matching(nom)
            print("VOITURE icônes \(icones.count)")
            if icones.count > 0 { icones.element(boundBy: icones.count - 1).tap(); break }
        }
        sleep(22)
    }
}
