import ExpoModulesCore
import Foundation

public final class BottoHapticsModule: Module {
    private let output = SystemHapticOutput()

    public func definition() -> ModuleDefinition {
        Name("BottoHaptics")

        Function("getPreferences") {
            let defaults = UserDefaults.standard
            // Keep the preference keys used in the SwiftUI app across upgrades.
            return [
                "mode": defaults.string(forKey: "botto.haptics.mode") ?? "playful",
                "streamingEnabled": defaults.bool(forKey: "botto.haptics.streaming"),
            ] as [String: Any]
        }

        Function("setPreferences") { (mode: String, streamingEnabled: Bool) in
            let defaults = UserDefaults.standard
            defaults.set(mode, forKey: "botto.haptics.mode")
            defaults.set(streamingEnabled, forKey: "botto.haptics.streaming")
        }

        AsyncFunction("play") { [output] (kind: String, style: String?, intensity: Double?) in
            MainActor.assumeIsolated {
                output.play(kind: kind, style: style, intensity: intensity)
            }
        }.runOnQueue(.main)

        AsyncFunction("cancel") { [output] in
            MainActor.assumeIsolated { output.cancel() }
        }.runOnQueue(.main)

        OnDestroy { [output] in
            DispatchQueue.main.async { output.cancel() }
        }
    }
}
