import Foundation

/// The v1 avatar stored beside a look for older clients.
nonisolated public struct BotAppearance: Codable, Equatable, Sendable {
    private var fields: [String: JSONValue]
    public var rawShape: String? { fields["shape"]?.text }
    public var color: String? { fields["color"]?.text }
    public var custom: Bool { fields["custom"]?.flag ?? false }
    public var expression: String? { fields["expression"]?.text }
    public var imageKind: String? { fields["imageKind"]?.text }
    public var bottoPreviewSHA256: String? { fields["bottoPreviewSHA256"]?.text }
    public var geometry: BotAvatarGeometry? { BotAvatarGeometry.fromRecipe(rawShape) }

    public init(rawShape: String? = nil, color: String? = nil, custom: Bool = false,
                imageKind: String? = nil, expression: String? = nil, bottoPreviewSHA256: String? = nil) {
        fields = ["custom": .bool(custom)]
        fields["shape"] = rawShape.map(JSONValue.string)
        fields["color"] = color.map(JSONValue.string)
        fields["imageKind"] = imageKind.map(JSONValue.string)
        fields["expression"] = expression.map(JSONValue.string)
        fields["bottoPreviewSHA256"] = bottoPreviewSHA256.map(JSONValue.string)
    }

    public init(from decoder: Decoder) throws {
        fields = try [String: JSONValue](from: decoder)
    }

    public func encode(to encoder: Encoder) throws {
        try fields.encode(to: encoder)
    }

    func replacingMirror(with mirror: BotAppearance) -> BotAppearance {
        var result = self
        for key in ["shape", "color", "custom", "imageKind"] {
            result.fields[key] = mirror.fields[key]
        }
        return result
    }
}
