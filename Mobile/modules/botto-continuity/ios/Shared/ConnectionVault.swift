import Foundation
import Security

enum ContinuityError: LocalizedError {
    case unavailableStorage, unreadableConnection, invalidSetupID, unsupportedHistory
    var errorDescription: String? {
        switch self {
        case .unavailableStorage: "Botto couldn’t open its secure connection storage. Unlock your iPhone and try again."
        case .unreadableConnection: "Botto couldn’t read the saved connection configuration."
        case .invalidSetupID: "Invalid Botto setup ID."
        case .unsupportedHistory: "Botto couldn’t import the saved drafts."
        }
    }
}

/// Match App/State/ConnectionVault.swift, including its unfiltered default-group lookup.
struct ConnectionVault {
    var read: ([String: Any]) -> (OSStatus, Data?) = { request in
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        return (status, result as? Data)
    }
    var update: ([String: Any], [String: Any]) -> OSStatus = { SecItemUpdate($0 as CFDictionary, $1 as CFDictionary) }
    var add: ([String: Any]) -> OSStatus = { SecItemAdd($0 as CFDictionary, nil) }
    var delete: ([String: Any]) -> OSStatus = { SecItemDelete($0 as CFDictionary) }

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.sree.botto.connection",
         kSecAttrAccount as String: "primary"]
    }

    func load() throws -> String? {
        var request = query
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        let (status, data) = read(request)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data else { throw ContinuityError.unavailableStorage }
        guard let json = String(data: data, encoding: .utf8) else { throw ContinuityError.unreadableConnection }
        return json
    }

    func save(_ json: String) throws {
        let attributes: [String: Any] = [
            kSecValueData as String: Data(json.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        let status = update(query, attributes)
        if status == errSecItemNotFound {
            var item = query
            attributes.forEach { item[$0.key] = $0.value }
            guard add(item) == errSecSuccess else { throw ContinuityError.unavailableStorage }
        } else if status != errSecSuccess { throw ContinuityError.unavailableStorage }
    }

    func clear() throws {
        let status = delete(query)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw ContinuityError.unavailableStorage }
    }
}
