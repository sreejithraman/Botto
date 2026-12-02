import Foundation

/// Owned by the module's serial queue. An isolated launch never enters the persistent stores.
final class ContinuityStorage {
    private let vault: ConnectionVault?
    private var memory: String?

    init(arguments: [String], vault: ConnectionVault = ConnectionVault()) {
        #if targetEnvironment(simulator) || SWIFT_PACKAGE
        self.vault = arguments.contains("--isolated-ui-test") ? nil : vault
        #else
        self.vault = vault
        #endif
    }

    func load() throws -> String? {
        guard let vault else { return memory }
        return try vault.load()
    }

    func save(_ value: String) throws {
        guard let vault else { memory = value; return }
        try vault.save(value)
    }

    func clear() throws {
        guard let vault else { memory = nil; return }
        try vault.clear()
    }

    func importData(setupID: String) throws -> LegacyData {
        guard let setup = UUID(uuidString: setupID) else { throw ContinuityError.invalidSetupID }
        guard vault != nil else { return .init(settings: .init(), drafts: []) }
        let support = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                  appropriateFor: nil, create: true)
        return try LegacyImport.load(setup: setup, support: support, defaults: .standard)
    }
}
