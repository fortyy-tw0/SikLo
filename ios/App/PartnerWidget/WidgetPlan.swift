import Foundation

/// What the app hands to the widget: the words for each day ahead (widgetPlan in lib/shareWords.ts).
/// Used by both the app and the widget.
struct WidgetPlan: Decodable {
    struct Day: Decodable {
        let d: String
        let t: String
        let s: String
    }

    let name: String
    let days: [Day]

    static var file: URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: "group.ph.siklo.app")?
            .appendingPathComponent("widget.json")
    }

    static func read() -> WidgetPlan? {
        guard let file, let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(WidgetPlan.self, from: data)
    }
}
