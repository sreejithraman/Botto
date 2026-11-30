import Foundation
import Testing
@testable import BottoCore

private let catJSON = #"{"version":1,"id":"cat","name":"Cat","body":{"path":"M18 34 L18 12 Q18 8 23 12 L35 24 Q50 20 65 24 L77 12 Q82 8 82 12 L82 34 Q90 40 88 62 Q88 86 50 88 Q12 86 12 62 Q10 40 18 34 Z"},"eyes":{"x":50,"y":48,"spacing":16,"scale":1}}"#

@Test func customAvatarAcceptsNewSilhouetteAndRoundtripsItsShapeRecipe() throws {
    let cat = try BotAvatarGeometry(json: catJSON)
    #expect(cat.name == "Cat")
    #expect(cat.bodyPath.hasPrefix("M18 34"))
    #expect(BotAvatarGeometry.fromRecipe(cat.recipe) == cat)

}

@Test func customAvatarStructuralDecoderRejectsWrongSchemaAndExcessiveData() throws {
    let invalid = [
        catJSON.replacingOccurrences(of: "\"version\":1", with: "\"version\":2"),
        catJSON.replacingOccurrences(of: "\"version\":1", with: "\"version\":1,\"color\":\"red\""),
        catJSON.replacingOccurrences(of: "\"path\":", with: "\"path\":4,\"extra\":"),
        catJSON.replacingOccurrences(of: "18 34 Z", with: "18 34 Z" + String(repeating: " ", count: 6000)),
        catJSON + String(repeating: " ", count: 8192)
    ]
    for json in invalid { #expect(throws: (any Error).self) { try BotAvatarGeometry(json: json) } }
    for text in ["", "null", "{}", "[]", "```json\n" + catJSON + "\n```"] {
        #expect(throws: (any Error).self) { try BotAvatarGeometry(json: text) }
    }
    let missingID = catJSON.replacingOccurrences(of: #""id":"cat","#, with: "")
    #expect(throws: (any Error).self) { try BotAvatarGeometry(json: missingID) }
}

@Test func customAvatarStructuralDecoderPreservesTheFullCanonicalPathLanguage() async throws {
    let paths = [
        "m50 10 a40 40 0 1 1 0 80 a40 40 0 1 1 0 -80",
        "M20 20 h60 v60 h-60 z",
        "M30 12 C80 12 88 20 88 50 S80 88 50 88 C20 88 12 80 12 50 S20 12 30 12 Z",
        "M30 12 H70 Q88 12 88 30 V70 T70 88 H30 Q12 88 12 70 V30 T30 12 Z"
    ]
    for path in paths {
        let geometry = try geometryDefinition(path: path)
        #expect(geometry.bodyPath == path)
        #expect(try BotAvatarGeometry(json: geometry.json) == geometry)
        #expect(try await BotAvatarEngine.shared.validate(geometry).id == "fixture")
    }
    for scale in [0.6, 1.8] {
        let geometry = try geometryDefinition(path: paths[0], scale: scale)
        #expect(geometry.eyes.scale == scale)
        #expect(try await BotAvatarEngine.shared.validate(geometry).eyes.scale == scale)
    }
    // Coordinate controls and semantic path/face constraints belong to the reference engine.
    let broadControls = try geometryDefinition(path: "M20 20 C-20 20 120 80 80 80 Z")
    #expect(broadControls.bodyPath.contains("-20"))
    #expect(try geometryDefinition(path: "M8 8 L9 8").bodyPath == "M8 8 L9 8")
}

@Test func customAvatarUnknownFutureAndMalformedRecipesRemainOpaque() throws {
    let cat = try BotAvatarGeometry(json: catJSON)
    let values = ["botto-path:2:some-future-payload", "botto-path:1:invalid*", "botto-path:1:",
                  cat.recipe.replacingOccurrences(of: "botto-path:1:", with: "botto-path:3:")]
    for raw in values {
        #expect(BotAvatarGeometry.fromRecipe(raw) == nil)
        let appearance = BotAppearance(rawShape: raw, color: "#123456", custom: true)
        let restored = try JSONDecoder().decode(BotAppearance.self, from: JSONEncoder().encode(appearance))
        #expect(restored.rawShape == raw && BotAvatarGeometry.fromRecipe(restored.rawShape) == nil)

    }
    let old = try JSONDecoder().decode(BotAppearance.self, from: Data(##"{"shape":"cloud","custom":true,"color":"#123456"}"##.utf8))
    #expect(old.rawShape == "cloud" && BotAvatarGeometry.fromRecipe(old.rawShape) == nil)
}

@Test func customAvatarUsesTheOpenBotAvatarV1IdentityAndCanonicalJSON() throws {
    let cat = try BotAvatarGeometry(json: catJSON)
    #expect(cat.id == "cat")
    #expect(try BotAvatarGeometry(json: cat.json) == cat)
    let object = try #require(JSONSerialization.jsonObject(with: Data(cat.json.utf8)) as? [String: Any])
    #expect(Set(object.keys) == ["version", "id", "name", "body", "eyes"])
    #expect(object["id"] as? String == "cat")
}

@Test func customAvatarCanonicalEngineOwnsSemanticRejectionAndNormalization() async throws {
    let tooSmall = try geometryDefinition(path: "M8 8 L9 8 L9 9 Z")
    await #expect(throws: (any Error).self) { try await BotAvatarEngine.shared.validate(tooSmall) }
    for id in ["", "-cat", "cat-", "Cat", "cat_2", "cät", "cat.cat", String(repeating: "a", count: 41)] {
        let json = catJSON.replacingOccurrences(of: #""id":"cat""#, with: "\"id\":\"\(id)\"")
        let structural = try BotAvatarGeometry(json: json)
        await #expect(throws: (any Error).self) { try await BotAvatarEngine.shared.validate(structural) }
    }
    let whitespace = try BotAvatarGeometry(json: catJSON.replacingOccurrences(of: #""name":"Cat""#, with: #""name":"  Cat  ""#))
    let normalized = try await BotAvatarEngine.shared.validate(whitespace)
    #expect(normalized.name == "Cat")
}

@Test func catalogDefinitionsPassCanonicalValidation() async throws {
    #expect(BotLook.catalog.count == 26)
    for entry in BotLook.catalog {
        let canonical = try await BotAvatarEngine.shared.validate(entry.definition)
        #expect(canonical.id == entry.id)
    }
}

private func geometryDefinition(path: String, scale: Double = 1) throws -> BotAvatarGeometry {
    let definition: [String: Any] = ["version": 1, "id": "fixture", "name": "Fixture", "body": ["path": path],
        "eyes": ["x": 50, "y": 46, "spacing": 16, "scale": scale]]
    let data = try JSONSerialization.data(withJSONObject: definition)
    return try BotAvatarGeometry(json: String(decoding: data, as: UTF8.self))
}
