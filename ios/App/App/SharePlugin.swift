import Capacitor
import UIKit
import WidgetKit

/// The iPhone's own share window, and the widget for a shared calendar (lib/nativeShare.ts).
@objc(SharePlugin)
public class SharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SharePlugin"
    public let jsName = "Share"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWidget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "placeWidget", returnType: CAPPluginReturnPromise)
    ]

    @objc func send(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController else {
                call.reject("Could not open the share window")
                return
            }
            let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, done, _, _ in
                if done { call.resolve() } else { call.reject("Closed") }
            }
            // An iPad shows it as a bubble, which needs a place to point to
            sheet.popoverPresentationController?.sourceView = screen.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: screen.view.bounds.midX, y: screen.view.bounds.maxY - 80, width: 0, height: 0)
            screen.present(sheet, animated: true)
        }
    }

    /// The widget is a separate program, so its words go in a folder both can read.
    @objc func setWidget(_ call: CAPPluginCall) {
        guard let file = WidgetPlan.file else {
            call.reject("The widget cannot be reached") // the app was signed without its app group
            return
        }
        do {
            if let plan = call.getString("plan") {
                try Data(plan.utf8).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            } else if FileManager.default.fileExists(atPath: file.path) {
                try FileManager.default.removeItem(at: file)
            }
        } catch {
            call.reject("Could not update the widget")
            return
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    /// An iPhone app cannot offer to place its widget: the person adds it.
    @objc func placeWidget(_ call: CAPPluginCall) {
        call.resolve(["asked": false])
    }
}
