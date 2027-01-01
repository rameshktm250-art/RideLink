import Foundation
import UIKit
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Starts, updates and ends the navigation Live Activity, and passes taps on its buttons
/// (gen3connect://la/share | mute | end) back to the web app as "action" events.
@objc(LiveActivityPlugin)
public class LiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveActivityPlugin"
    public let jsName = "LiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeCommand", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(openedURL(_:)), name: .capacitorOpenURL, object: nil)
    }

    @objc func openedURL(_ n: Notification) {
        guard let info = n.object as? [String: Any], let url = info["url"] as? URL,
              url.scheme == "gen3connect", url.host == "la" else { return }
        let action = url.lastPathComponent
        notifyListeners("action", data: ["action": action], retainUntilConsumed: true)
    }

    #if canImport(ActivityKit)
    @available(iOS 16.2, *)
    private func state(_ o: JSObject?) -> Gen3NavAttributes.ContentState {
        let s = o ?? [:]
        return Gen3NavAttributes.ContentState(
            symbol: s["symbol"] as? String ?? "arrow.up",
            distance: s["distance"] as? String ?? "",
            road: s["road"] as? String ?? "",
            eta: s["eta"] as? String ?? "",
            remain: s["remain"] as? String ?? "",
            thenSymbol: s["thenSymbol"] as? String ?? "",
            thenDistance: s["thenDistance"] as? String ?? "",
            progress: (s["progress"] as? NSNumber)?.doubleValue ?? 0,
            phase: s["phase"] as? String ?? "nav",
            tft: s["tft"] as? Bool ?? false)
    }
    #endif

    /// A Siri / Shortcuts request waiting for the web app (written by Gen3Intents.swift), read once.
    @objc func takeCommand(_ call: CAPPluginCall) {
        let key = "gen3.siri.cmd"
        if let d = UserDefaults.standard.dictionary(forKey: key) as? [String: String] {
            UserDefaults.standard.removeObject(forKey: key)
            call.resolve(["cmd": d["cmd"] ?? "", "q": d["q"] ?? ""])
        } else {
            call.resolve([:])
        }
    }

    @objc func available(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            call.resolve(["available": ActivityAuthorizationInfo().areActivitiesEnabled])
            return
        }
        #endif
        call.resolve(["available": false])
    }

    @objc func start(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { call.resolve(["started": false, "reason": "Live Activities are off for Gen3 Connect in Settings"]); return }
            let st = state(call.getObject("state"))
            let dest = call.getString("destination") ?? ""
            Task {
                // one trip at a time
                for a in Activity<Gen3NavAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
                do {
                    _ = try Activity.request(attributes: Gen3NavAttributes(destination: dest), content: .init(state: st, staleDate: nil), pushType: nil)
                    call.resolve(["started": true])
                } catch {
                    call.resolve(["started": false, "reason": error.localizedDescription])
                }
            }
            return
        }
        #endif
        call.resolve(["started": false, "reason": "Needs iOS 16.2 or newer"])
    }

    @objc func update(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let st = state(call.getObject("state"))
            Task {
                for a in Activity<Gen3NavAttributes>.activities { await a.update(.init(state: st, staleDate: nil)) }
                call.resolve()
            }
            return
        }
        #endif
        call.resolve()
    }

    @objc func end(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let final = call.getObject("state").map { state($0) }
            let now = call.getBool("now") ?? false
            Task {
                for a in Activity<Gen3NavAttributes>.activities {
                    let content = final.map { ActivityContent(state: $0, staleDate: nil) }
                    await a.end(content, dismissalPolicy: now ? .immediate : .after(Date().addingTimeInterval(60)))
                }
                call.resolve()
            }
            return
        }
        #endif
        call.resolve()
    }
}
