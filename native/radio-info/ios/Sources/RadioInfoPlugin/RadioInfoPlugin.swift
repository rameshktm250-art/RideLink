import Foundation
import Capacitor
import CoreTelephony

/// Reports which mobile data generation the phone is on (5G / 4G / 3G / 2G), for the status icons.
/// Read-only; no permissions needed.
@objc(RadioInfoPlugin)
public class RadioInfoPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RadioInfoPlugin"
    public let jsName = "RadioInfo"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise)
    ]
    private let info = CTTelephonyNetworkInfo()

    @objc func get(_ call: CAPPluginCall) {
        var tech = ""
        let all = info.serviceCurrentRadioAccessTechnology ?? [:]
        if let id = info.dataServiceIdentifier, let t = all[id] { tech = t } else if let t = all.values.first { tech = t }
        call.resolve(["tech": tech, "gen": RadioInfoPlugin.generation(tech)])
    }

    static func generation(_ t: String) -> String {
        switch t {
        case CTRadioAccessTechnologyNR, CTRadioAccessTechnologyNRNSA: return "5G"
        case CTRadioAccessTechnologyLTE: return "4G"
        case CTRadioAccessTechnologyWCDMA, CTRadioAccessTechnologyHSDPA, CTRadioAccessTechnologyHSUPA,
             CTRadioAccessTechnologyCDMAEVDORev0, CTRadioAccessTechnologyCDMAEVDORevA,
             CTRadioAccessTechnologyCDMAEVDORevB, CTRadioAccessTechnologyeHRPD: return "3G"
        case CTRadioAccessTechnologyGPRS, CTRadioAccessTechnologyEdge, CTRadioAccessTechnologyCDMA1x: return "2G"
        default: return ""
        }
    }
}
