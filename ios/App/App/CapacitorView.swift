import SwiftUI
import Capacitor

/// SikLo's own native parts, added to the ones Capacitor finds by itself.
class SikLoViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ProtectPlugin())
        bridge?.registerPluginInstance(SharePlugin())
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SikLoViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
