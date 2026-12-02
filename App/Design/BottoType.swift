import SwiftUI
import UIKit

/// Botto's text styles in Allo (SIL OFL 1.1, LICENSES/Allo.txt), the typeface Botto Desktop uses.
/// One variable file is drawn at two roundnesses, as Desktop's tokens set them (`typeface` and
/// `type` in `packages/core/src/tokens/tokens.json`): rounder for display styles, calmer for text.
/// Sizes follow Dynamic Type by the same style names; weights and roundness mirror the tokens.
enum BottoTextStyle: CaseIterable {
    case largeTitle, title1, title2, title3, headline, body, callout, subheadline, footnote, caption

    /// The `ROND` axis value for each family, from `tokens.typeface`.
    static let displayRoundness: CGFloat = 100
    static let textRoundness: CGFloat = 25

    var isDisplay: Bool { [.largeTitle, .title1, .title2, .title3, .headline].contains(self) }

    /// `wght` from `tokens.type`.
    var weight: CGFloat {
        switch self {
        case .largeTitle, .title1: 800
        case .title2, .title3: 750
        case .headline: 700
        case .body, .callout, .subheadline: 400
        case .footnote: 600
        case .caption: 500
        }
    }

    var textStyle: UIFont.TextStyle {
        switch self {
        case .largeTitle: .largeTitle
        case .title1: .title1
        case .title2: .title2
        case .title3: .title3
        case .headline: .headline
        case .body: .body
        case .callout: .callout
        case .subheadline: .subheadline
        case .footnote: .footnote
        case .caption: .caption1
        }
    }

    private static let axis = (weight: 0x7767_6874, opticalSize: 0x6F70_737A, roundness: 0x524F_4E44)

    /// Allo at this style's Dynamic Type size, or the system's rounded face if Allo isn't registered.
    func font(for category: UIContentSizeCategory) -> UIFont {
        let traits = UITraitCollection(preferredContentSizeCategory: category)
        let size = UIFont.preferredFont(forTextStyle: textStyle, compatibleWith: traits).pointSize
        let variations: [Int: CGFloat] = [
            Self.axis.weight: weight,
            Self.axis.opticalSize: min(32, max(9, size)),
            Self.axis.roundness: isDisplay ? Self.displayRoundness : Self.textRoundness,
        ]
        let descriptor = UIFontDescriptor(fontAttributes: [
            .name: "AlloVariable-Regular",
            UIFontDescriptor.AttributeName(rawValue: kCTFontVariationAttribute as String): variations,
        ])
        let allo = UIFont(descriptor: descriptor, size: size)
        if allo.fontName.hasPrefix("AlloVariable") { return allo }
        let system = UIFont.systemFont(ofSize: size, weight: UIFont.Weight((weight - 400) / 700))
        return system.fontDescriptor.withDesign(isDisplay ? .rounded : .default)
            .map { UIFont(descriptor: $0, size: size) } ?? system
    }
}

private struct BottoFont: ViewModifier {
    let style: BottoTextStyle
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    func body(content: Content) -> some View {
        content.font(Font(style.font(for: category)))
    }

    private var category: UIContentSizeCategory {
        switch dynamicTypeSize {
        case .xSmall: .extraSmall
        case .small: .small
        case .medium: .medium
        case .large: .large
        case .xLarge: .extraLarge
        case .xxLarge: .extraExtraLarge
        case .xxxLarge: .extraExtraExtraLarge
        case .accessibility1: .accessibilityMedium
        case .accessibility2: .accessibilityLarge
        case .accessibility3: .accessibilityExtraLarge
        case .accessibility4: .accessibilityExtraExtraLarge
        case .accessibility5: .accessibilityExtraExtraExtraLarge
        @unknown default: .large
        }
    }
}

extension View {
    /// Sets text in Botto's typeface at a design-token style, scaled with Dynamic Type.
    func bottoFont(_ style: BottoTextStyle) -> some View { modifier(BottoFont(style: style)) }
}
