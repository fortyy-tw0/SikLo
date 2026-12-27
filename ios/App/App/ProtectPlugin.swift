import Capacitor
import LocalAuthentication
import UIKit

/// What the app lock and backup need from the iPhone itself (lib/protect.ts):
/// Face ID or Touch ID, hiding the app in the app switcher, and the save window.
@objc(ProtectPlugin)
public class ProtectPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "ProtectPlugin"
    public let jsName = "Protect"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "biometry", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "confirm", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveFile", returnType: CAPPluginReturnPromise)
    ]

    private var hides = false
    private var cover: UIView?
    private var saving: (call: CAPPluginCall, file: URL)?

    override public func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(leaving), name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(returned), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    // MARK: Face ID or Touch ID

    @objc func biometry(_ call: CAPPluginCall) {
        let context = LAContext()
        var name: Any = NSNull()
        if context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) {
            name = context.biometryType == .faceID ? "Face ID" : "Touch ID"
        }
        call.resolve(["name": name])
    }

    @objc func confirm(_ call: CAPPluginCall) {
        let context = LAContext()
        context.localizedFallbackTitle = "" // SikLo's own code is the other way in, not the phone's passcode
        context.evaluatePolicy(
            .deviceOwnerAuthenticationWithBiometrics,
            localizedReason: call.getString("reason") ?? "Open SikLo"
        ) { ok, _ in
            call.resolve(["ok": ok])
        }
    }

    // MARK: App switcher

    @objc func hide(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.hides = on
            call.resolve()
        }
    }

    @objc private func leaving() {
        guard hides, cover == nil, let window = bridge?.viewController?.view.window else { return }
        let view = UIView(frame: window.bounds)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.backgroundColor = bridge?.webView?.backgroundColor ?? .systemBackground
        window.addSubview(view)
        cover = view
    }

    @objc private func returned() {
        // A moment for the page to put the lock up first
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
            guard UIApplication.shared.applicationState == .active else { return }
            self.cover?.removeFromSuperview()
            self.cover = nil
        }
    }

    // MARK: Save window

    @objc func saveFile(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = Data(base64Encoded: text), !data.isEmpty else {
            call.reject("Nothing to save")
            return
        }
        // The window copies from a file. It is already encrypted, and removed afterwards.
        let name = (call.getString("name") ?? "siklo.siklobackup").replacingOccurrences(of: "/", with: "-")
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do {
            try data.write(to: file, options: [.atomic, .completeFileProtection])
        } catch {
            call.reject("Could not save")
            return
        }
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController, self.saving == nil else {
                call.reject("Could not open the save window")
                return
            }
            self.saving = (call, file)
            let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            picker.delegate = self
            screen.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finish(saved: !urls.isEmpty)
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(saved: false)
    }

    private func finish(saved: Bool) {
        guard let (call, file) = saving else { return }
        saving = nil
        try? FileManager.default.removeItem(at: file)
        call.resolve(["saved": saved])
    }
}
