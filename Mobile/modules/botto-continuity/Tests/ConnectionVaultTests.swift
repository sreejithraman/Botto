import Foundation
import Security
import Testing
@testable import BottoContinuityShared

struct ConnectionVaultTests {
    @Test func invalidUTF8ReportsAnUnreadableConnection() {
        let vault = ConnectionVault(read: { _ in (errSecSuccess, Data([0xFF])) })
        #expect(throws: ContinuityError.unreadableConnection) { try vault.load() }
    }

    @Test func operationsMatchTheFrozenVaultAndPreserveBytes() throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.sree.botto.connection",
            kSecAttrAccount as String: "primary",
        ]
        let source = #" { "serverURL" : "https:\/\/fixture.invalid" } "#
        let attributes: [String: Any] = [
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecValueData as String: Data(source.utf8),
        ]
        var stored: Data?
        var locked = false
        var adds = 0
        let vault = ConnectionVault(read: { request in
            var expected = query
            expected[kSecMatchLimit as String] = kSecMatchLimitOne
            expected[kSecReturnData as String] = true
            #expect(NSDictionary(dictionary: expected).isEqual(to: request))
            if locked { return (errSecInteractionNotAllowed, nil) }
            return (stored == nil ? errSecItemNotFound : errSecSuccess, stored)
        }, update: { request, values in
            #expect(NSDictionary(dictionary: query).isEqual(to: request))
            #expect(NSDictionary(dictionary: attributes).isEqual(to: values))
            if locked { return errSecInteractionNotAllowed }
            return stored == nil ? errSecItemNotFound : errSecSuccess
        }, add: { item in
            #expect(NSDictionary(dictionary: query.merging(attributes) { _, new in new }).isEqual(to: item))
            stored = item[kSecValueData as String] as? Data
            adds += 1
            return errSecSuccess
        }, delete: { request in
            #expect(NSDictionary(dictionary: query).isEqual(to: request))
            if locked { return errSecInteractionNotAllowed }
            defer { stored = nil }
            return stored == nil ? errSecItemNotFound : errSecSuccess
        })
        #expect(try vault.load() == nil)
        try vault.save(source)
        try vault.save(source)
        #expect(try vault.load() == source)
        locked = true
        #expect(throws: (any Error).self) { try vault.load() }
        #expect(throws: (any Error).self) { try vault.save(source) }
        #expect(throws: (any Error).self) { try vault.clear() }
        locked = false
        #expect(adds == 1)
        #expect(try vault.load() == source)
        try vault.clear()
        try vault.clear()
        #expect(try vault.load() == nil)
    }
}
