import Foundation
import Testing
@testable import BottoContinuityShared

struct IsolatedStorageTests {
    @Test func isolatedLaunchUsesOnlyProcessMemory() throws {
        let args = ["Botto", "--isolated-ui-test"]
        let unreachable = ConnectionVault(
            read: { _ in Issue.record("accessed Keychain"); return (-1, nil) },
            update: { _, _ in Issue.record("accessed Keychain"); return -1 },
            add: { _ in Issue.record("accessed Keychain"); return -1 },
            delete: { _ in Issue.record("accessed Keychain"); return -1 }
        )
        let store = ContinuityStorage(arguments: args, vault: unreachable)
        #expect(try store.load() == nil)
        try store.save("fixture")
        #expect(try store.load() == "fixture")
        #expect(try store.importData(setupID: UUID().uuidString) == LegacyData(settings: .init(), drafts: []))
        #expect(try ContinuityStorage(arguments: args, vault: unreachable).load() == nil)
        try store.clear()
        #expect(try store.load() == nil)
    }
}
