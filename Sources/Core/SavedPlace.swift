import Foundation

/// Destination gardée sur le téléphone, proposée d'un geste au prochain trajet.
struct SavedPlace: Codable, Equatable, Identifiable {
    var name: String
    var detail: String
    var point: GeoPoint

    var id: String { "\(name)|\(point.latitude)|\(point.longitude)" }

    /// Place `place` en tête. Le même endroit (à 50 m près) n'apparaît qu'une fois.
    static func adding(_ place: SavedPlace, to list: [SavedPlace], limit: Int = 8) -> [SavedPlace] {
        Array(([place] + list.filter { Geo.distance($0.point, place.point) > 50 }).prefix(limit))
    }
}
