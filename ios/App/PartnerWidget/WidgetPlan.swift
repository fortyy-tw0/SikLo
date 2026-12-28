import CryptoKit
import Foundation

/// What the app hands to the widget (lib/nativeShare.ts): the words for each day ahead, and
/// where to look for newer ones. Used by both the app and the widget.
struct WidgetPlan: Codable {
    struct Day: Codable {
        let d: String
        let t: String
        let s: String
    }

    struct Words: Codable {
        let name: String
        let days: [Day]
    }

    /// What the service holds, once opened (lock in lib/share.ts).
    private struct Parcel: Decodable {
        struct Shared: Decodable { let made: String }
        let shared: Shared
        let plan: Words?
    }

    /// Nil when the person no longer wants it on a Home Screen.
    var plan: Words?
    let url: URL
    let id: String
    let key: String
    var made: String

    static var file: URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: "group.ph.siklo.app")?
            .appendingPathComponent("widget.json")
    }

    static func read() -> WidgetPlan? {
        guard let file, let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(WidgetPlan.self, from: data)
    }

    /// Nil empties the widget. Newer dates that the widget fetched itself are not replaced by older ones.
    static func keep(_ now: WidgetPlan?) throws {
        guard let file else { throw CocoaError(.fileNoSuchFile) }
        guard let now else {
            if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
            return
        }
        if let had = read(), had.id == now.id, had.made > now.made { return }
        try JSONEncoder().encode(now).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    /// Fetches the newest dates. Without a connection, what is there stays. Sends nothing about this iPhone or its owner.
    static func refresh() async {
        guard var kept = read() else { return }
        var request = URLRequest(url: kept.url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        request.httpShouldHandleCookies = false
        guard let (data, response) = try? await URLSession(configuration: .ephemeral).data(for: request),
              let status = (response as? HTTPURLResponse)?.statusCode,
              read()?.id == kept.id // the app may have changed it meanwhile
        else { return }
        if status == 410 { try? keep(nil) } // sharing stopped
        guard status == 200,
              let sealed = Data(base64Encoded: data),
              let box = try? AES.GCM.SealedBox(combined: sealed),
              let plain = try? AES.GCM.open(box, using: SymmetricKey(data: bytes(kept.key)), authenticating: bytes(kept.id)),
              let parcel = try? JSONDecoder().decode(Parcel.self, from: plain),
              parcel.shared.made > kept.made
        else { return }
        kept.plan = parcel.plan
        kept.made = parcel.shared.made
        try? keep(kept)
    }

    private static func bytes(_ hex: String) -> Data {
        let digits = Array(hex)
        return Data(stride(from: 0, to: digits.count - 1, by: 2).compactMap { UInt8(String(digits[$0 ... $0 + 1]), radix: 16) })
    }
}
