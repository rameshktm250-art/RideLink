import SwiftUI
import WidgetKit
#if canImport(ActivityKit)
import ActivityKit
#endif

// Gen3 Connect navigation Live Activity: Lock Screen card + Dynamic Island (compact / minimal / expanded).
// Rounded icons, app orange, compact.

private let orange = Color(red: 1.0, green: 0.416, blue: 0.0)
private let orangeLight = Color(red: 1.0, green: 0.541, blue: 0.227)
private let grey = Color(white: 0.72)

@main
struct Gen3LiveActivityBundle: WidgetBundle {
    var body: some Widget {
        Gen3NavLiveActivity()
    }
}

@available(iOS 16.2, *)
private struct TurnBadge: View {
    let state: Gen3NavAttributes.ContentState
    var size: CGFloat
    var body: some View {
        ZStack {
            Circle().fill(bg)
                .shadow(color: state.phase == "now" ? orange.opacity(0.9) : orange.opacity(0.45), radius: state.phase == "now" ? size * 0.35 : size * 0.2)
            Image(systemName: symbol)
                .font(.system(size: size * 0.5, weight: .bold))
                .foregroundColor(.white)
        }
        .frame(width: size, height: size)
    }
    private var bg: Color {
        switch state.phase {
        case "arrived": return Color(red: 0.086, green: 0.639, blue: 0.29)
        case "rerouting": return Color(white: 0.24)
        default: return orange
        }
    }
    private var symbol: String {
        switch state.phase {
        case "arrived": return "checkmark"
        case "rerouting": return "arrow.triangle.2.circlepath"
        default: return state.symbol
        }
    }
}

@available(iOS 16.2, *)
private struct Headline: View {
    let state: Gen3NavAttributes.ContentState
    var big: CGFloat
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title).font(.system(size: big, weight: .heavy, design: .rounded)).foregroundColor(.white).lineLimit(1)
            Text(sub).font(.system(size: big * 0.62, weight: .semibold, design: .rounded)).foregroundColor(state.phase == "rerouting" ? grey : orangeLight).lineLimit(1)
        }
    }
    private var title: String {
        switch state.phase {
        case "arrived": return "Arrived"
        case "rerouting": return "Rerouting…"
        case "now": return "Now"
        default: return state.distance
        }
    }
    private var sub: String {
        if state.phase == "rerouting" { return "Finding a motorcycle route" }
        return state.road.isEmpty ? "Continue" : state.road
    }
}

@available(iOS 16.2, *)
private struct Chip: View {
    let text: String
    var symbol: String? = nil
    var body: some View {
        HStack(spacing: 4) {
            if let s = symbol { Image(systemName: s).font(.system(size: 10, weight: .bold)) }
            Text(text).font(.system(size: 11.5, weight: .semibold, design: .rounded)).lineLimit(1)
        }
        .foregroundColor(.white)
        .padding(.horizontal, 9).padding(.vertical, 3)
        .background(Capsule().fill(Color.white.opacity(0.12)))
    }
}

@available(iOS 16.2, *)
private struct ActionButton: View {
    let title: String
    let symbol: String
    let action: String
    var red = false
    var body: some View {
        Link(destination: URL(string: "gen3connect://la/\(action)")!) {
            HStack(spacing: 6) {
                Image(systemName: symbol).font(.system(size: 13, weight: .bold))
                Text(title).font(.system(size: 13, weight: .semibold, design: .rounded))
            }
            .foregroundColor(.white)
            .frame(maxWidth: .infinity, minHeight: 38)
            .background(Capsule().fill(red ? Color(red: 0.725, green: 0.11, blue: 0.11) : Color.white.opacity(0.12)))
        }
    }
}

@available(iOS 16.2, *)
struct Gen3NavLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: Gen3NavAttributes.self) { context in
            // Lock Screen / banner
            let s = context.state
            VStack(spacing: 10) {
                HStack(spacing: 12) {
                    TurnBadge(state: s, size: 50)
                    Headline(state: s, big: 25)
                    Spacer(minLength: 4)
                    VStack(alignment: .trailing, spacing: 0) {
                        Text(s.eta).font(.system(size: 19, weight: .heavy, design: .rounded)).foregroundColor(.white)
                        Text("arrive").font(.system(size: 11)).foregroundColor(grey)
                    }
                }
                ProgressView(value: min(max(s.progress, 0), 1)).tint(orange)
                HStack(spacing: 6) {
                    if !s.thenSymbol.isEmpty && s.phase != "arrived" { Chip(text: "then \(s.thenDistance)", symbol: s.thenSymbol) }
                    Chip(text: s.remain)
                    Spacer(minLength: 0)
                    HStack(spacing: 4) {
                        Image(systemName: s.tft ? "checkmark.circle.fill" : "exclamationmark.circle")
                            .font(.system(size: 11)).foregroundColor(s.tft ? .green : .yellow)
                        Text(s.tft ? "TFT" : "Phone only").font(.system(size: 11)).foregroundColor(grey)
                    }
                }
            }
            .padding(16)
            .activityBackgroundTint(Color.black.opacity(0.72))
            .activitySystemActionForegroundColor(orange)
            .widgetURL(URL(string: "gen3connect://la/open"))
        } dynamicIsland: { context in
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    TurnBadge(state: s, size: 46).padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    Headline(state: s, big: 22).frame(maxWidth: .infinity, alignment: .leading)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 0) {
                        Text(s.eta).font(.system(size: 18, weight: .heavy, design: .rounded)).foregroundColor(.white)
                        Text(s.remain).font(.system(size: 10.5)).foregroundColor(grey).lineLimit(1)
                    }
                    .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 10) {
                        ProgressView(value: min(max(s.progress, 0), 1)).tint(orange)
                        HStack(spacing: 8) {
                            ActionButton(title: "Share", symbol: "square.and.arrow.up", action: "share")
                            ActionButton(title: "Mute", symbol: "speaker.slash.fill", action: "mute")
                            ActionButton(title: "End", symbol: "xmark", action: "end", red: true)
                        }
                    }
                    .padding(.top, 4)
                }
            } compactLeading: {
                TurnBadge(state: s, size: 24)
            } compactTrailing: {
                Text(s.phase == "now" ? "Now" : s.phase == "arrived" ? "Arrived" : s.phase == "rerouting" ? "…" : s.distance)
                    .font(.system(size: 14, weight: .bold, design: .rounded))
                    .foregroundColor(s.phase == "now" ? .white : orangeLight)
            } minimal: {
                TurnBadge(state: s, size: 22)
            }
            .widgetURL(URL(string: "gen3connect://la/open"))
            .keylineTint(orange)
        }
    }
}
