import Security
import Testing
@testable import BottoPushShared

struct PushPairingVaultTests {
    @Test func retiresOnlyTheOriginalNotificationKeyAfterUnlock() throws {
        var accounts: Set<String> = ["pairing-v1", "t3-pairing-v1"]
        var locked = true
        func delete(_ query: [String: Any]) -> OSStatus {
            #expect(query[kSecClass as String] as? String == kSecClassGenericPassword as String)
            #expect(query[kSecAttrService as String] as? String == "com.sree.botto.push")
            guard let account = query[kSecAttrAccount as String] as? String else {
                Issue.record("Keychain deletion needs an exact account")
                return errSecParam
            }
            #expect(account == "pairing-v1")
            if locked { return errSecInteractionNotAllowed }
            return accounts.remove(account) == nil ? errSecItemNotFound : errSecSuccess
        }

        #expect(throws: PushError.unavailableStorage) { try PushPairingVault.retireLegacyPairing(delete: delete) }
        #expect(accounts == ["pairing-v1", "t3-pairing-v1"])
        locked = false
        try PushPairingVault.retireLegacyPairing(delete: delete)
        try PushPairingVault.retireLegacyPairing(delete: delete)
        #expect(accounts == ["t3-pairing-v1"])
    }
}
