import SwiftUI

/// Couleurs de l'application web (`windows/css/joie.css`, thème de nuit).
enum Theme {
    static let background = Color(red: 0.075, green: 0.098, blue: 0.263)
    static let panel = Color(red: 0.102, green: 0.125, blue: 0.306)
    static let line = Color(red: 0.22, green: 0.26, blue: 0.5)
    /// Accent lisible sur fond sombre : icônes, sélection.
    static let accent = Color(red: 0.561, green: 0.651, blue: 1)
    /// Boutons principaux (« Démarrer »), avec un texte `onSun`.
    static let sun = Color(red: 1, green: 0.788, blue: 0.122)
    static let onSun = Color(red: 0.169, green: 0.122, blue: 0)
    /// Tracé du trajet sur la carte de l'iPhone et de la voiture.
    static let route = UIColor(red: 0.294, green: 0.455, blue: 1, alpha: 1)
    static let green = Color(red: 0.557, green: 0.89, blue: 0.365)
    static let muted = Color(red: 0.69, green: 0.73, blue: 0.88)
    static let danger = Color(red: 0.95, green: 0.3, blue: 0.3)
    /// Fond des panneaux de conduite.
    static let hud = Color(red: 0.102, green: 0.125, blue: 0.306)
    static let spotify = Color(red: 0.12, green: 0.84, blue: 0.38)
}

/// Carte translucide commune à tous les panneaux.
struct PanelStyle: ViewModifier {
    var radius: CGFloat = 20
    func body(content: Content) -> some View {
        content
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(Theme.line.opacity(0.7), lineWidth: 1))
    }
}

extension View {
    func panel(radius: CGFloat = 20) -> some View { modifier(PanelStyle(radius: radius)) }
}

/// Bouton rond utilisé sur la carte.
struct RoundButton: View {
    let systemName: String
    var tint: Color = .white
    var background: Color? = nil
    var size: CGFloat = 52
    var label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: size * 0.38, weight: .semibold))
                .foregroundStyle(tint)
                .frame(width: size, height: size)
                .background {
                    if let background { Circle().fill(background) } else { Circle().fill(.ultraThinMaterial) }
                }
                .overlay(Circle().stroke(Theme.line.opacity(0.7), lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// Heure d'arrivée au format « 14:32 ».
enum ETAFormat {
    private static let formatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.dateFormat = "HH:mm"
        return f
    }()

    static func arrival(in seconds: TimeInterval) -> String {
        formatter.string(from: Date().addingTimeInterval(seconds))
    }
}
