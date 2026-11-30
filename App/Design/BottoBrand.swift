import Foundation
import BottoCore

enum BottoBrand {
    static let tagline = "Big ideas. Little sidekicks."

    struct Avatar: Identifiable, Sendable {
        let id: String
        let shape: String
        /// A swatch id from the catalog's palette.
        let swatch: String
        let onboardingSize: CGFloat
        let onboardingRoll: Double

        var face: BotLook {
            let color = BotLook.palette.first { $0.id == swatch }!
            return BotLook(shape: shape, definition: BotLook.entry(shape)?.definition, color: color.hex)
        }

        var profile: BotProfile {
            BotProfile(id: "botto-brand-\(id)", name: "",
                       look: face)
        }
    }

    static let squircle = Avatar(id: "squircle", shape: "bot", swatch: "orange", onboardingSize: 76, onboardingRoll: -6)
    static let circle = Avatar(id: "circle", shape: "egg", swatch: "blue", onboardingSize: 60, onboardingRoll: 6)
    static let drop = Avatar(id: "drop", shape: "flame", swatch: "purple", onboardingSize: 50, onboardingRoll: -3)

    static let onboardingAvatars = [squircle, circle, drop]
}
