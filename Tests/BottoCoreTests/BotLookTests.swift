import CryptoKit
import Foundation
import Testing
@testable import BottoCore

struct BotLookTests {
    private func fixtures() throws -> JSONValue {
        let url = Bundle.module.url(forResource: "look-v2-fixtures", withExtension: "json", subdirectory: "Fixtures")!
        return try JSONDecoder().decode(JSONValue.self, from: Data(contentsOf: url))
    }
    @Test func catalogMatchesTheSharedFixtureDigest() throws {
        let bytes = try Data(contentsOf: BotLook.catalogURL)
        let digest = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
        #expect(digest == (try fixtures()["catalogSha256"].text))
    }

    @Test func sharedSmallEdgeCases() throws {
        for row in try fixtures()["smallEdge"].list! {
            let edge = BotLook.smallEdge(body: row["body"].text!, size: row["size"].number!)
            #expect(edge == row["expect"].text, Comment(rawValue: row["name"].text!))
        }
    }

    @Test func mixesHexColors() {
        #expect(BotLook.mix("#8b5cf6", "#0b0d14", 0.8) == "#251d41")
        #expect(BotLook.mix("  #8B5CF6\t", "\n#0B0D14 ", 0.8) == "#251d41")
        for invalid in ["white", "#fff", "#12345", "#+12345"] {
            #expect(BotLook.mix(invalid, "#000000", 0.5) == invalid)
            #expect(BotLook.mix(" #ABCDEF ", invalid, 0.5) == " #ABCDEF ")
        }
        #expect(BotLook.mix("#8040c0", "#c08040", -2) == "#0000ff")
        #expect(BotLook.mix("#8040c0", "#c08040", 2) == "#ffc000")
        #expect(BotLook.mix("#00017f", "#010080", 0.5) == "#010180")
    }

    @Test func whiteAndLemonKeepAnEdgeAtEverySmallSize() {
        for size in [22.0, 32, 34, 38, 40, 44] {
            let edged = BotLook.palette.filter { BotLook.smallEdge(body: $0.hex, size: size) != nil }.map(\.id)
            #expect(edged == ["white", "lemon"], "\(size) pt")
        }
    }

    @Test func sharedMigrationCases() async throws {
        for row in try fixtures()["migrate"].list! {
            let avatar = try row["avatar"].fields.map { _ in try JSONDecoder().decode(BotAppearance.self, from: JSONEncoder().encode(row["avatar"])) }
            let result = try await BotLook.migrate(avatar)
            let expected = row["expect"]
            if expected["random"].flag == true { #expect(result == nil, Comment(rawValue: row["name"].text!)); continue }
            let look = try #require(result)
            #expect(look.shape == expected["shape"].text)
            #expect(look.definition?.id == expected["definitionId"].text)
            #expect(look.color == expected["color"].text, Comment(rawValue: row["name"].text!))
            #expect(look.texture == expected["texture"].text)
            #expect(look.mood == expected["mood"].text)
            #expect(look.origin == expected["origin"].text)
        }
    }
    @Test func sharedResolveCases() async throws {
        for row in try fixtures()["resolve"].list! {
            let look = try JSONDecoder().decode(BotLook.self, from: JSONEncoder().encode(row["look"]))
            let result = await look.resolve()
            let expected = row["expect"]
            #expect(result.definition.id == expected["definitionId"].text, Comment(rawValue: row["name"].text!))
            #expect(result.color == expected["color"].text)
            #expect(result.texture == expected["texture"].text)
            #expect(result.mood == expected["mood"].text)
        }
    }
    @Test func sharedMirrorCases() async throws {
        for row in try fixtures()["mirror"].list! {
            let look = try JSONDecoder().decode(BotLook.self, from: JSONEncoder().encode(row["look"]))
            let mirror = look.mirrorV1(definition: await look.resolve().definition)
            #expect(BotAvatarGeometry.fromRecipe(mirror.rawShape)?.id == row["expect"]["recipeDecodesTo"].text)
            #expect(mirror.color == row["expect"]["color"].text)
            #expect(mirror.custom)
            #expect(try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(mirror))["imageKind"].text == "shape")
        }
    }
    @Test func rollsUseCatalogAndWeights() throws {
        var generator = Seeded()
        var counts: [String: Int] = [:]
        var current = BotLook.roll(using: &generator)
        for _ in 0..<10_000 {
            let next = BotLook.roll(using: &generator, current: current)
            let entry = try #require(BotLook.entry(next.shape))
            #expect(next.shape != current.shape)
            #expect(next.definition == entry.definition)
            #expect(entry.colors.contains { id in BotLook.palette.contains { $0.id == id && $0.hex == next.color } })
            #expect(next.origin == "random")
            #expect(next.color != current.color)
            counts[next.texture!, default: 0] += 1
            let kept = BotLook.roll(using: &generator, current: next, locks: .init(shape: true, color: true, texture: true))
            #expect(kept.shape == next.shape && kept.color == next.color && kept.texture == next.texture)
            current = next
        }
        for (texture, fraction) in zip(BotLook.textures, [0.3, 0.3, 0.2, 0.1, 0.1]) {
            #expect(abs(Double(counts[texture, default: 0]) / 10_000 - fraction) < 0.02)
        }
    }
    @Test func firstRollIgnoresKeepToggles() {
        var regular = Seeded()
        var locked = Seeded()
        for _ in 0..<32 {
            let expected = BotLook.roll(using: &regular)
            let actual = BotLook.roll(using: &locked, locks: .init(shape: true, color: true, texture: true))
            #expect(actual.shape == expected.shape && actual.color == expected.color && actual.texture == expected.texture)
        }
    }
    @Test func unknownFieldsSurvive() throws {
        let source = Data(#"{"v":3,"shape":"cat","future":{"value":true}}"#.utf8)
        let look = try JSONDecoder().decode(BotLook.self, from: source)
        let next = BotLook.roll().mergingUnknownFields(from: look)
        let value = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(next))
        #expect(value["future"]["value"].flag == true)
    }
    @Test func migrationPropagatesOperationalValidationErrors() async throws {
        let avatar = BotAppearance(rawShape: BotLook.signature.definition.recipe, custom: true)
        for failure in [BotAvatarEngineError.unavailable, .invalidFrame] {
            do {
                _ = try await BotLook.migrate(avatar, validate: { _ in throw failure })
                Issue.record("Expected migration to propagate \(failure)")
            } catch let error as BotAvatarEngineError {
                #expect(error == failure)
            }
        }
        let rejected = try await BotLook.migrate(avatar, validate: { _ in
            throw BotAvatarEngineError.invalidDefinition(["Invalid contour"])
        })
        #expect(rejected == nil)
    }
    @Test func cachedDefinitionPreservesRawFieldsUntilEdited() throws {
        let source = Data(#"{"v":2,"shape":"custom","definition":{"version":1,"future":true},"color":17,"texture":{"future":true},"extra":[1,2]}"#.utf8)
        var look = try JSONDecoder().decode(BotLook.self, from: source)
        #expect(look.definition == nil)
        let original = try JSONDecoder().decode(JSONValue.self, from: source)
        let roundTrip = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(look))
        #expect(roundTrip == original)
        look.definition = BotLook.signature.definition
        #expect(look.definition == BotLook.signature.definition)
        let edited = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(look))
        #expect(edited["definition"]["id"].text == BotLook.signature.id)
        #expect(edited["texture"] == original["texture"])
        #expect(edited["extra"] == original["extra"])
    }
    private struct Seeded: RandomNumberGenerator {
        var state: UInt64 = 42
        mutating func next() -> UInt64 {
            state &+= 0x9e3779b97f4a7c15
            var value = state
            value = (value ^ (value >> 30)) &* 0xbf58476d1ce4e5b9
            value = (value ^ (value >> 27)) &* 0x94d049bb133111eb
            return value ^ (value >> 31)
        }
    }
}
