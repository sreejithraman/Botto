import Foundation

struct LegacyData: Codable, Equatable {
    struct Settings: Codable, Equatable {
        var appearance: String?
        var hapticsMode: String?
        var streaming: Bool?
    }
    struct Draft: Codable, Equatable {
        let profileID: String
        // Only a draft with a known thread can seed a Space composer.
        let spaceID: String?
        let text: String
    }
    let settings: Settings
    let drafts: [Draft]
}

enum LegacyImport {
    // Decode only draft-bearing fields from App/State/LocalHistory.swift and ConversationBook.swift.
    private struct Header: Decodable { let version: Int? }
    private struct V1: Decodable {
        struct Conversation: Decodable { let storedID: String }
        let conversations: [String: Conversation]
        let drafts: [String: String]
    }
    private struct V2: Decodable {
        struct Book: Decodable { let records: [Record] }
        struct ID: Decodable {
            let text: String
            enum CodingKeys: String, CodingKey { case bytes }
            init(from decoder: Decoder) throws {
                let data = try decoder.container(keyedBy: CodingKeys.self).decode(Data.self, forKey: .bytes)
                guard !data.isEmpty, let text = String(data: data, encoding: .utf8) else {
                    throw ContinuityError.unsupportedHistory
                }
                self.text = text
            }
        }
        struct Identity: Decodable { let profile, stored: ID }
        enum Binding: Decodable {
            case provisionalMain(legacyStored: ID?)
            case identified(Identity)
        }
        struct Draft: Decodable { let text: String }
        struct Variant: Decodable { let draft: Draft }
        struct Record: Decodable {
            let profile: ID
            let binding: Binding
            let draft: Draft
            let isUnverified: Bool?
            let preservedVariants: [Variant]?
        }
        let book: Book
    }

    static func drafts(from data: Data) throws -> [LegacyData.Draft] {
        let decoder = JSONDecoder()
        switch try decoder.decode(Header.self, from: data).version {
        case nil: // The first LocalHistory format has no version key.
            let history = try decoder.decode(V1.self, from: data)
            return history.drafts.compactMap { profile, text in
                guard !text.isEmpty else { return nil }
                let thread = history.conversations.first { $0.key.utf8.elementsEqual(profile.utf8) }?.value.storedID
                return .init(profileID: profile, spaceID: thread, text: text)
            }
        case 2:
            let history = try decoder.decode(V2.self, from: data)
            var drafts: [LegacyData.Draft] = []
            for record in history.book.records {
                let thread: String?
                switch record.binding {
                case .identified(let identity) where identity.profile.text.utf8.elementsEqual(record.profile.text.utf8):
                    thread = identity.stored.text
                case .provisionalMain(let id): thread = id?.text
                default: thread = nil
                }
                if !record.draft.text.isEmpty {
                    drafts.append(.init(profileID: record.profile.text, spaceID: record.isUnverified == true ? nil : thread,
                                        text: record.draft.text))
                }
                for variant in record.preservedVariants ?? [] where !variant.draft.text.isEmpty {
                    drafts.append(.init(profileID: record.profile.text, spaceID: nil, text: variant.draft.text))
                }
            }
            return drafts
        default: throw ContinuityError.unsupportedHistory
        }
    }

    // The protected snapshot itself is the completion marker. Never edit the SwiftUI source.
    static func load(setup: UUID, support: URL, defaults: UserDefaults) throws -> LegacyData {
        var directory = support.appending(path: "BottoContinuity", directoryHint: .isDirectory)
        let name = setup.uuidString + ".json"
        let snapshot = directory.appending(path: name)
        do { return try JSONDecoder().decode(LegacyData.self, from: Data(contentsOf: snapshot)) }
        catch let error as CocoaError where error.code == .fileReadNoSuchFile { }

        let source = support.appending(path: "Botto").appending(path: name)
        let imported: [LegacyData.Draft]
        do { imported = try drafts(from: Data(contentsOf: source)) }
        catch let error as CocoaError where error.code == .fileReadNoSuchFile { imported = [] }

        let settings = LegacyData.Settings(appearance: defaults.string(forKey: "botto.appearance"),
                                           hapticsMode: defaults.string(forKey: "botto.haptics.mode"),
                                           streaming: defaults.object(forKey: "botto.haptics.streaming") as? Bool)
        let result = LegacyData(settings: settings, drafts: imported)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var attributes = URLResourceValues()
        attributes.isExcludedFromBackup = true
        try directory.setResourceValues(attributes)
        try JSONEncoder().encode(result).write(to: snapshot, options: [.atomic, .completeFileProtection])
        return result
    }
}
