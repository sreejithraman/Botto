import Foundation
import Testing
@testable import BottoCore

/// Rules Botto Desktop's TypeScript client shares with BottoCore read these fixtures on both sides
/// (packages/core/test/sharedFixtures.test.ts).
@Suite struct T3SharedFixtureTests {
    private func fixture(_ name: String) throws -> Data {
        let url = try #require(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures/T3"))
        return try Data(contentsOf: url)
    }

    /// Every client derives a bot's project and Main Space IDs from the same names.
    @Test func stableIDsMatchEveryClient() throws {
        let cases = try JSONDecoder().decode([[String: String]].self, from: fixture("stable-ids"))
        #expect(!cases.isEmpty)
        for entry in cases {
            let name = try #require(entry["name"])
            #expect(T3ProjectionMapper.stableUUID(name).uuidString == entry["id"])
        }
    }

    /// bot.json reads and writes back byte for byte, so clients don't churn each other's saves.
    @Test func botManifestRoundTripsByteForByte() throws {
        let data = try fixture("bot-manifest")
        let manifest = try JSONDecoder().decode(T3BotManifest.self, from: data)
        #expect(manifest.mainThreadID == "4A6F1C2B-0D3E-4F5A-8B9C-1D2E3F4A5B6C")
        #expect(try T3BotBootstrap.manifestJSON(manifest) == String(decoding: data, as: UTF8.self))
    }
}
