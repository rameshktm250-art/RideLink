import AppIntents
import Foundation

/// Hands a Siri / Shortcuts request to the web app. The Live Activity plugin passes it on (takeCommand).
enum Gen3Siri {
    static let key = "gen3.siri.cmd"
    static func put(_ d: [String: String]) { UserDefaults.standard.set(d, forKey: key) }
}

@available(iOS 16.0, *)
struct NavigateToIntent: AppIntent {
    static let title: LocalizedStringResource = "Navigate to a place"
    static let description = IntentDescription("Start directions to a place and show them on your KTM TFT.")
    static let openAppWhenRun: Bool = true

    @Parameter(title: "Where to?", requestValueDialog: "Where do you want to go?")
    var destination: String

    static var parameterSummary: some ParameterSummary { Summary("Navigate to \(\.$destination)") }

    func perform() async throws -> some IntentResult {
        Gen3Siri.put(["cmd": "navigate", "q": destination])
        return .result()
    }
}

@available(iOS 16.0, *)
struct NavigateHomeIntent: AppIntent {
    static let title: LocalizedStringResource = "Navigate home"
    static let description = IntentDescription("Start directions to your saved Home.")
    static let openAppWhenRun: Bool = true
    func perform() async throws -> some IntentResult {
        Gen3Siri.put(["cmd": "navigate", "q": "home"])
        return .result()
    }
}

@available(iOS 16.0, *)
struct NavigateWorkIntent: AppIntent {
    static let title: LocalizedStringResource = "Navigate to work"
    static let description = IntentDescription("Start directions to your saved Work.")
    static let openAppWhenRun: Bool = true
    func perform() async throws -> some IntentResult {
        Gen3Siri.put(["cmd": "navigate", "q": "work"])
        return .result()
    }
}

@available(iOS 16.0, *)
struct EndRideIntent: AppIntent {
    static let title: LocalizedStringResource = "End the ride"
    static let description = IntentDescription("Stop the current navigation.")
    static let openAppWhenRun: Bool = true
    func perform() async throws -> some IntentResult {
        Gen3Siri.put(["cmd": "end"])
        return .result()
    }
}

@available(iOS 16.0, *)
struct Gen3Shortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: NavigateHomeIntent(),
                    phrases: ["Navigate home with \(.applicationName)", "Take me home with \(.applicationName)"],
                    shortTitle: "Navigate home", systemImageName: "house.fill")
        AppShortcut(intent: NavigateWorkIntent(),
                    phrases: ["Navigate to work with \(.applicationName)", "Take me to work with \(.applicationName)"],
                    shortTitle: "Navigate to work", systemImageName: "briefcase.fill")
        AppShortcut(intent: NavigateToIntent(),
                    phrases: ["Navigate with \(.applicationName)", "Start a ride with \(.applicationName)"],
                    shortTitle: "Navigate to a place", systemImageName: "arrow.triangle.turn.up.right.diamond.fill")
        AppShortcut(intent: EndRideIntent(),
                    phrases: ["End the ride with \(.applicationName)", "Stop navigation in \(.applicationName)"],
                    shortTitle: "End ride", systemImageName: "xmark.circle.fill")
    }
}
