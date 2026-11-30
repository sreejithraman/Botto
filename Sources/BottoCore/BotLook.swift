import Foundation

/// The saved cross-client look. Unknown fields survive edits and encoding.
nonisolated public struct BotLook: Codable, Equatable, Sendable {
    private var fields: [String: JSONValue]
    private enum DefinitionKey: String, CodingKey { case definition }
    private var cachedDefinition: BotAvatarGeometry?
    public var v: Int { get { fields["v"]?.integer ?? 0 } set { fields["v"] = .number(Double(newValue)) } }
    public var shape: String { get { fields["shape"]?.text ?? "" } set { fields["shape"] = .string(newValue) } }
    public var color: String? { get { fields["color"]?.text } set { fields["color"] = newValue.map(JSONValue.string) } }
    public var texture: String? { get { fields["texture"]?.text } set { fields["texture"] = newValue.map(JSONValue.string) } }
    public var mood: String? { get { fields["mood"]?.text } set { fields["mood"] = newValue.map(JSONValue.string) } }
    public var origin: String? { get { fields["origin"]?.text } set { fields["origin"] = newValue.map(JSONValue.string) } }
    public var definition: BotAvatarGeometry? {
        get { cachedDefinition }
        set {
            cachedDefinition = newValue
            fields["definition"] = newValue.flatMap { try? JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode($0)) }
        }
    }
    public var isSaved: Bool { v >= 2 && fields["shape"]?.text != nil }

    public init(v: Int = 2, shape: String, definition: BotAvatarGeometry? = nil, color: String? = nil,
                texture: String? = "flat", mood: String? = "neutral", origin: String? = nil) {
        fields = [:]
        self.v = v; self.shape = shape; self.definition = definition
        self.color = color; self.texture = texture; self.mood = mood; self.origin = origin
    }
    public init(from decoder: any Decoder) throws {
        fields = (try? decoder.singleValueContainer().decode([String: JSONValue].self)) ?? [:]
        let container = try? decoder.container(keyedBy: DefinitionKey.self)
        cachedDefinition = try? container?.decode(BotAvatarGeometry.self, forKey: .definition)
    }
    public func encode(to encoder: any Encoder) throws { try fields.encode(to: encoder) }
    public static func decode(_ data: Data) -> BotLook? {
        guard let value = try? JSONDecoder().decode(Self.self, from: data), value.isSaved else { return nil }
        return value
    }
    public func mergingUnknownFields(from old: BotLook?) -> BotLook {
        var result = self
        for (key, value) in old?.fields ?? [:] where !Self.knownKeys.contains(key) { result.fields[key] = value }
        return result
    }
    private static let knownKeys: Set<String> = ["v", "shape", "definition", "color", "texture", "mood", "origin"]

    public struct CatalogEntry: Codable, Sendable {
        public let id: String
        public let name: String
        public let color: String
        public let colors: [String]
        public let definition: BotAvatarGeometry
    }
    public struct Swatch: Codable, Sendable {
        public let id: String
        public let name: String
        public let hex: String
    }
    private struct Catalog: Decodable, Sendable {
        let looks: [CatalogEntry]
        let palette: [Swatch]
        let signature: String
        let legacy: Legacy
        let random: RandomWeights
        struct RandomWeights: Decodable, Sendable { let textureWeights: [String: Int] }
        struct Legacy: Decodable, Sendable { let shapes: [String: String] }
    }
    private static let data: Catalog = {
        let url = Bundle.module.url(forResource: "BottoAvatarCatalog", withExtension: "json")!
        return try! JSONDecoder().decode(Catalog.self, from: Data(contentsOf: url))
    }()
    public static var catalog: [CatalogEntry] { data.looks }
    public static var palette: [Swatch] { data.palette }
    private static let entriesByID = Dictionary(uniqueKeysWithValues: data.looks.map { ($0.id, $0) })
    public static func entry(_ id: String?) -> CatalogEntry? { id.flatMap { entriesByID[$0] } }
    public static func definition(for id: String) -> BotAvatarGeometry { entry(id)?.definition ?? signature.definition }
    public static let signature = entriesByID[data.signature]!
    public static let textures = ["flat", "fluffy", "glass", "sticker", "neon"]
    public static let fallback = BotLook(shape: signature.id, definition: signature.definition, color: "#7a7a7a")
    public struct Resolved: Equatable, Sendable {
        public let definition: BotAvatarGeometry
        public let color: String
        public let texture: String
        public let mood: String
    }
    public var displayDefinition: BotAvatarGeometry {
        Self.entry(shape)?.definition ?? definition ?? Self.signature.definition
    }
    public var displayColor: String {
        let hex = color?.lowercased()
        return hex.flatMap { Self.isHex($0) ? $0 : nil }
            ?? Self.entry(shape)?.color ?? Self.signature.color
    }
    public func resolve(availableTextures: [String] = BotLook.textures) async -> Resolved {
        let entry = Self.entry(shape)
        var geometry = entry?.definition
        if geometry == nil, let stored = definition { geometry = try? await BotAvatarEngine.shared.validate(stored) }
        return Resolved(definition: geometry ?? Self.signature.definition,
                        color: displayColor,
                        texture: texture.flatMap { Self.textures.contains($0) && availableTextures.contains($0) ? $0 : nil } ?? "flat",
                        mood: mood == "happy" ? "happy" : "neutral")
    }
    private static func isHex(_ value: String) -> Bool {
        value.utf8.count == 7 && value.first == "#" && value.dropFirst().allSatisfy { $0.isHexDigit && $0.isASCII }
    }
    public func choosing(shape entry: CatalogEntry? = nil, color hex: String? = nil) -> BotLook {
        var next = self
        next.shape = entry?.id ?? shape
        next.definition = entry?.definition ?? displayDefinition
        next.color = hex ?? displayColor
        next.origin = "chosen"
        return next
    }

    public struct Locks: Sendable {
        public var shape: Bool
        public var color: Bool
        public var texture: Bool
        public init(shape: Bool = false, color: Bool = false, texture: Bool = false) {
            self.shape = shape; self.color = color; self.texture = texture
        }
    }
    public static func roll(current: BotLook? = nil, locks: Locks = .init()) -> BotLook {
        var generator = SystemRandomNumberGenerator()
        return roll(using: &generator, current: current, locks: locks)
    }
    public static func roll<R: RandomNumberGenerator>(using generator: inout R, current: BotLook? = nil, locks: Locks = .init()) -> BotLook {
        let candidates = catalog.filter { $0.id != current?.shape }
        let kept = locks.shape ? Self.entry(current?.shape) : nil
        let entry = kept ?? candidates.randomElement(using: &generator)!
        let colors = entry.colors.compactMap { id in palette.first { $0.id == id }?.hex }
        let alternatives = colors.filter { $0 != current?.color }
        let color = locks.color ? current?.color ?? colors[0] : (alternatives.isEmpty ? colors : alternatives).randomElement(using: &generator)!
        let weighted = textures.flatMap { Array(repeating: $0, count: data.random.textureWeights[$0] ?? 0) }
        let texture = locks.texture ? current?.texture ?? "flat" : weighted.randomElement(using: &generator)!
        return BotLook(shape: entry.id, definition: entry.definition, color: color, texture: texture,
                       mood: current?.mood ?? "neutral", origin: "random")
    }
    public static func migrate(_ avatar: BotAppearance?,
                               validate: @Sendable (BotAvatarGeometry) async throws -> BotAvatarGeometry = {
                                   try await BotAvatarEngine.shared.validate($0)
                               }) async throws -> BotLook? {
        guard let avatar, avatar.custom, let old = avatar.rawShape,
              old != "blobatar", !old.hasPrefix("blobatar:") else { return nil }
        let entry = Self.entry(data.legacy.shapes[old])
        var geometry = entry?.definition
        var shape = entry?.id
        if old.hasPrefix("botto-path:1:"), let recipe = decodeRecipe(old) {
            do {
                geometry = try await validate(recipe)
                shape = "custom"
            } catch BotAvatarEngineError.invalidDefinition {
                return nil
            }
        }
        guard let geometry, let shape else { return nil }
        let color: String
        if let source = avatar.color, let parsed = BotAvatarColors.presentation(source) {
            if let preset = BotAvatarColors.preset(for: source) { color = nearestSwatch(hex: preset.hex) }
            else { color = String(parsed.prefix(7)) }
        } else { color = entry?.color ?? signature.color }
        return BotLook(shape: shape, definition: geometry, color: color, texture: "flat",
                       mood: avatar.expression == "happy" ? "happy" : "neutral", origin: "migrated")
    }
    public static func encodeRecipe(_ definition: BotAvatarGeometry) -> String { definition.recipe }
    public static func decodeRecipe(_ raw: String) -> BotAvatarGeometry? { BotAvatarGeometry.fromRecipe(raw) }
    public func mirrorV1() async -> BotAppearance {
        let drawn = await resolve()
        return mirrorV1(definition: drawn.definition)
    }
    public func mirrorV1(definition: BotAvatarGeometry) -> BotAppearance {
        BotAppearance(rawShape: Self.encodeRecipe(definition), color: displayColor, custom: true, imageKind: "shape")
    }
    public static func nearestSwatch(hex: String) -> String {
        guard isHex(hex) else { return signature.color }
        let point = oklab(hex)
        return palette.min { a, b in
            distance(point, oklab(a.hex)) < distance(point, oklab(b.hex))
        }!.hex
    }
    private static func distance(_ a: [Double], _ b: [Double]) -> Double {
        zip(a, b).reduce(0) { $0 + pow($1.0 - $1.1, 2) }
    }
    private static func oklab(_ hex: String) -> [Double] {
        let chars = Array(hex.dropFirst())
        let rgb = stride(from: 0, to: 6, by: 2).map { index -> Double in
            let value = Double(Int(String(chars[index...index + 1]), radix: 16) ?? 0) / 255
            return value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
        }
        let r = rgb[0], g = rgb[1], b = rgb[2]
        let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
                1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
                0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
    }
}
