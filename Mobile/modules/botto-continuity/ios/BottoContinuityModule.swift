import ExpoModulesCore
import Foundation

public final class BottoContinuityModule: Module {
    private let storage = ContinuityStorage(arguments: ProcessInfo.processInfo.arguments)
    private static let queue = DispatchQueue(label: "com.sree.botto.continuity")

    public func definition() -> ModuleDefinition {
        Name("BottoContinuity")

        AsyncFunction("loadConnection") { [storage] () throws -> String? in
            try storage.load()
        }.runOnQueue(Self.queue)

        AsyncFunction("saveConnection") { [storage] (value: String) in
            try storage.save(value)
        }.runOnQueue(Self.queue)

        AsyncFunction("clearConnection") { [storage] in
            try storage.clear()
        }.runOnQueue(Self.queue)

        AsyncFunction("importLegacyData") { [storage] (setupID: String) -> String in
            let snapshot = try storage.importData(setupID: setupID)
            return String(decoding: try JSONEncoder().encode(snapshot), as: UTF8.self)
        }.runOnQueue(Self.queue)
    }
}
