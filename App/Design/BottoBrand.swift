import Foundation
import BottoCore

enum BottoBrand {
    static let tagline = "Big ideas. Little sidekicks."

    struct Avatar: Identifiable, Sendable {
        let id: String
        let shape: String
        let colorPreset: String
        let onboardingSize: CGFloat
        let onboardingRoll: Double

        var face: BotLook {
            let color = BotAvatarColors.presets.first { $0.id == colorPreset }!
            return BotLook(shape: shape, definition: BotLook.catalog.first { $0.id == shape }?.definition, color: color.hex)
        }

        var profile: BotProfile {
            BotProfile(id: "botto-brand-\(id)", name: "",
                       look: face)
        }
    }

    static let squircle = Avatar(id: "squircle", shape: "bot", colorPreset: "orange", onboardingSize: 76, onboardingRoll: -6)
    static let circle = Avatar(id: "circle", shape: "egg", colorPreset: "blue", onboardingSize: 60, onboardingRoll: 6)
    static let drop = Avatar(id: "drop", shape: "flame", colorPreset: "purple", onboardingSize: 50, onboardingRoll: -3)

    static let onboardingAvatars = [squircle, circle, drop]
}
