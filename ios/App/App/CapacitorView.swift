import Foundation
import Network
import SwiftUI
import Capacitor

@objc(NativeTcpPrinterPlugin)
public class NativeTcpPrinterPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeTcpPrinterPlugin"
    public let jsName = "NativeTcpPrinter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise)
    ]

    @objc func send(_ call: CAPPluginCall) {
        guard let host = call.getString("host")?.trimmingCharacters(in: .whitespacesAndNewlines),
              !host.isEmpty,
              let dataBase64 = call.getString("dataBase64"),
              let payload = Data(base64Encoded: dataBase64),
              !payload.isEmpty else {
            call.reject("Missing host or print data.")
            return
        }

        let portNum = call.getInt("port") ?? 9100
        guard let nwPort = NWEndpoint.Port(rawValue: UInt16(clamping: portNum)) else {
            call.reject("Invalid port number.")
            return
        }

        let connection = NWConnection(host: NWEndpoint.Host(host), port: nwPort, using: .tcp)
        let queue = DispatchQueue(label: "com.businessbuddy.pos.tcpprint")
        var completed = false

        let finish: (_ errorMessage: String?) -> Void = { errorMessage in
            if completed { return }
            completed = true
            connection.cancel()
            if let errorMessage {
                call.reject(errorMessage)
            } else {
                call.resolve(["ok": true])
            }
        }

        queue.asyncAfter(deadline: .now() + 5.0) {
            finish("TCP printer connection timed out (\(host):\(portNum)).")
        }

        connection.stateUpdateHandler = { state in
            switch state {
            case .ready:
                connection.send(content: payload, completion: .contentProcessed { sendErr in
                    if let sendErr {
                        finish("TCP send failed: \(sendErr.localizedDescription)")
                    } else {
                        finish(nil)
                    }
                })
            case .failed(let err):
                finish("TCP connection failed: \(err.localizedDescription)")
            default:
                break
            }
        }
        connection.start(queue: queue)
    }
}

public class PosBridgeViewController: CAPBridgeViewController {
    public override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativeTcpPrinterPlugin())
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        PosBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
