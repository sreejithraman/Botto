import Foundation
import Testing
@testable import BottoContinuityShared

struct LegacyImportTests {
    @Test func importsDraftsPerSetupAndSettingsOnlyAtTheFirstUpgrade() throws {
        let directory = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let source = directory.appending(path: "Botto")
        try FileManager.default.createDirectory(at: source, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let suite = UUID().uuidString
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        defaults.set("dark", forKey: "botto.appearance")
        defaults.set("subtle", forKey: "botto.haptics.mode")
        defaults.set(false, forKey: "botto.haptics.streaming")
        let setup = UUID()
        let url = source.appending(path: setup.uuidString + ".json")
        let bytes = Data(#"{"drafts":{"bot":"  💬\n","other":"unbound"},"conversations":{"bot":{"storedID":"space"}}}"#.utf8)
        try bytes.write(to: url)
        func read(_ id: UUID) throws -> LegacyData {
            try LegacyImport.load(setup: id, support: directory, defaults: defaults)
        }
        let first = try read(setup)
        #expect(first.settings.appearance == "dark" && first.settings.hapticsMode == "subtle")
        #expect(first.settings.streaming == false)
        #expect(first.drafts.contains(.init(profileID: "bot", spaceID: nil, candidateSpaceID: "space", text: "  💬\n")))
        #expect(first.drafts.contains(.init(profileID: "other", spaceID: nil, text: "unbound")))
        #expect(try Data(contentsOf: url) == bytes)
        try Data("broken".utf8).write(to: url)
        defaults.set("light", forKey: "botto.appearance")
        #expect(try read(setup) == first)
        let otherSetup = UUID()
        let otherURL = source.appending(path: otherSetup.uuidString + ".json")
        try Data(#"{"drafts":{"bot":"second setup"},"conversations":{}}"#.utf8).write(to: otherURL)
        let other = try read(otherSetup)
        #expect(other.drafts.first?.text == "second setup" && other.settings == .init())
        #expect(defaults.string(forKey: "botto.appearance") == "light")
        try Data("broken".utf8).write(to: otherURL)
        #expect(try read(otherSetup) == other)
    }

    @Test func v2ProjectsExactThreadIDsAndPreservesUnboundAlternatives() throws {
        let json = #"""
        {"version":2,"book":{"records":[
          {"profile":{"bytes":"Ym90"},"binding":{"identified":{"canonical":true,"persistence":"durable","_0":{"profile":{"bytes":"Ym90"},"stored":{"bytes":"c3BhY2U="}}}},
           "draft":{"text":"current"},"preservedVariants":[{"draft":{"text":"older"}}]},
          {"profile":{"bytes":"Ym90"},"binding":{"provisionalMain":{"legacyStored":{"bytes":"c3BhY2U="}}},"draft":{"text":"candidate"}},
          {"profile":{"bytes":"Ym90"},"binding":{"provisionalMain":{}},"draft":{"text":"unbound"}},
          {"profile":{"bytes":"Ym90"},"binding":{"provisionalMain":{"legacyStored":{"bytes":"c3BhY2U="}}},"isUnverified":true,"draft":{"text":"recovered"}}
        ]}}
        """#
        #expect(try LegacyImport.drafts(from: Data(json.utf8)) == [
            .init(profileID: "bot", spaceID: "space", text: "current"),
            .init(profileID: "bot", spaceID: nil, text: "older"),
            .init(profileID: "bot", spaceID: nil, candidateSpaceID: "space", text: "candidate"),
            .init(profileID: "bot", spaceID: nil, text: "unbound"),
            .init(profileID: "bot", spaceID: nil, text: "recovered"),
        ])
    }

    @Test func failedImportCanRetryAfterHistoryBecomesReadable() throws {
        let directory = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let setup = UUID()
        let source = directory.appending(path: "Botto")
        try FileManager.default.createDirectory(at: source, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let url = source.appending(path: setup.uuidString + ".json")
        let defaults = try #require(UserDefaults(suiteName: UUID().uuidString))
        for invalid in ["{", #"{"version":3,"drafts":{}}"#] {
            try Data(invalid.utf8).write(to: url)
            #expect(throws: (any Error).self) { try LegacyImport.load(setup: setup, support: directory, defaults: defaults) }
        }
        try Data(#"{"drafts":{"bot":"retry"},"conversations":{}}"#.utf8).write(to: url)
        #expect(try LegacyImport.load(setup: setup, support: directory, defaults: defaults).drafts.first?.text == "retry")
    }
}
