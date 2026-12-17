import Foundation
#if canImport(ActivityKit)
import ActivityKit

/// Gen3 Connect navigation Live Activity. Keep this file identical in
/// native/live-activity (app side) and ios/App/LiveActivity (widget side).
@available(iOS 16.1, *)
public struct Gen3NavAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// SF Symbol for the next turn, e.g. "arrow.turn.up.right"
        public var symbol: String
        /// "250 m"
        public var distance: String
        /// "Queens St"
        public var road: String
        /// arrival clock, "12:24"
        public var eta: String
        /// "18 min · 5.1 km"
        public var remain: String
        /// the turn after next ("" = none) and how far after
        public var thenSymbol: String
        public var thenDistance: String
        /// 0…1 of the trip done
        public var progress: Double
        /// nav | now | rerouting | arrived
        public var phase: String
        /// the KTM TFT is showing the directions too
        public var tft: Bool
        public init(symbol: String, distance: String, road: String, eta: String, remain: String, thenSymbol: String, thenDistance: String, progress: Double, phase: String, tft: Bool) {
            self.symbol = symbol; self.distance = distance; self.road = road; self.eta = eta; self.remain = remain
            self.thenSymbol = thenSymbol; self.thenDistance = thenDistance; self.progress = progress; self.phase = phase; self.tft = tft
        }
    }
    public var destination: String
    public init(destination: String) { self.destination = destination }
}
#endif
