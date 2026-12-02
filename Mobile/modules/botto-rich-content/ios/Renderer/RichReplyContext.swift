import Foundation
import Observation

// The TypeScript parser admits complete assistant blocks. The Swift document
// builder independently checks the format, completion flag and UTF-8 budget.
enum ReplyContent {
    enum Format: String, Sendable { case html, svg, mermaid }
    static func previewByteLimit(for format: Format) -> Int {
        format == .mermaid ? 16_384 : 131_072
    }
    struct Block: Sendable {
        let id: Int
        let previewFormat: Format?
        let source: String
        let rawText: String
        let isComplete: Bool
    }
}

struct ExactReplyBlock: Hashable {
    let offset: Int
    let format: ReplyContent.Format?
    let source: Data
    let raw: Data
    let complete: Bool

    init(_ block: ReplyContent.Block) {
        offset = block.id
        format = block.previewFormat
        source = Data(block.source.utf8)
        raw = Data(block.rawText.utf8)
        complete = block.isComplete
    }
}

struct DiagramLayout: Hashable, Sendable {
    let dark: Bool
    let reduceMotion: Bool
    let width: CGFloat
    let viewportHeight: CGFloat?
    init?(dark: Bool, reduceMotion: Bool, width: CGFloat, viewportHeight: CGFloat?) {
        guard width.isFinite, width > 0,
              viewportHeight.map({ $0.isFinite && $0 > 0 }) ?? true else { return nil }
        self.dark = dark; self.reduceMotion = reduceMotion
        self.width = width; self.viewportHeight = viewportHeight
    }
}

enum RichReplyContext {
    case isolated
    case chat(RichReplyPresentations, Data, ExactReplyBlock)

    struct RequestIdentity: Equatable {
        let scope: UUID?
        let occurrence: Data?
    }

    @MainActor var requestIdentity: RequestIdentity {
        switch self {
        case .isolated: .init(scope: nil, occurrence: nil)
        case let .chat(scope, occurrence, _): .init(scope: scope.id, occurrence: occurrence)
        }
    }

    @MainActor func permits(_ block: ReplyContent.Block) -> Bool {
        if case let .chat(scope, occurrence, exact) = self {
            return exact == ExactReplyBlock(block) && scope.permits(exact, messageID: occurrence)
        }
        return true
    }

    @MainActor func lookup(_ block: ReplyContent.Block, layout: DiagramLayout) -> DiagramPresentation? {
        guard case let .chat(scope, occurrence, _) = self, permits(block) else { return nil }
        return scope.lookup(block, messageID: occurrence, layout: layout)
    }

    @MainActor func begin(_ block: ReplyContent.Block, layout: DiagramLayout?,
                          onRevoke: @escaping @MainActor () -> Void) -> DiagramAdmission {
        guard case let .chat(scope, occurrence, _) = self, permits(block) else { return .denied }
        return scope.begin(block, messageID: occurrence, layout: layout, onRevoke: onRevoke)
    }
}

// The enclosing transcript scroll view owns this bounded snapshot cache.
// Each installed row separately cancels its ticket on replacement or detach.
@MainActor final class RichReplyPresentations {
    let id = UUID()
    private var entries: [Key: DiagramPresentation] = [:]
    private var held: [WeakPresentation] = []
    private var work: [WeakTicket] = []
    struct Key: Hashable {
        let messageID: Data
        let block: ExactReplyBlock
        let layout: DiagramLayout
    }
    private final class WeakPresentation {
        weak var value: DiagramPresentation?
        let key: Key
        init(_ value: DiagramPresentation, key: Key) { self.value = value; self.key = key }
    }
    private final class WeakTicket {
        weak var value: DiagramRenderTicket?
        init(_ value: DiagramRenderTicket) { self.value = value }
    }
    // Empty message IDs belong only to the standalone renderer's private scope.
    private var installed: [Data: ExactReplyBlock] = [:]

    init() { DiagramMemory.shared.register(self) }

    func install(_ block: ExactReplyBlock, occurrence: Data) {
        installed[occurrence] = block
    }

    func remove(_ block: ExactReplyBlock, occurrence: Data) {
        if installed[occurrence] == block { installed.removeValue(forKey: occurrence) }
    }

    func permits(_ block: ExactReplyBlock, messageID: Data) -> Bool {
        messageID.isEmpty || installed[messageID] == block
    }

    func lookup(_ block: ReplyContent.Block, messageID: Data, layout: DiagramLayout) -> DiagramPresentation? {
        let key = Key(messageID: messageID, block: ExactReplyBlock(block), layout: layout)
        guard permits(key.block, messageID: messageID), let value = entries[key], value.isAvailable else { return nil }
        DiagramMemory.shared.touch(value)
        return value
    }
    func begin(_ block: ReplyContent.Block, messageID: Data, layout: DiagramLayout?,
               onRevoke: @escaping @MainActor () -> Void) -> DiagramAdmission {
        let exact = ExactReplyBlock(block)
        guard block.isComplete, block.previewFormat != nil, permits(exact, messageID: messageID) else { return .denied }
        if let layout, let result = lookup(block, messageID: messageID, layout: layout) {
            let activity = DiagramRenderTicket(scope: self, messageID: messageID, block: exact,
                                               layout: layout, reservesCapture: false, onRevoke: onRevoke)
            work.removeAll { $0.value == nil }; work.append(WeakTicket(activity))
            return .pixels(result, activity)
        }
        guard layout == nil || DiagramMemory.shared.canReserve() else { return .busy }
        let ticket = DiagramRenderTicket(scope: self, messageID: messageID, block: exact, layout: layout, onRevoke: onRevoke)
        work.removeAll { $0.value == nil }; work.append(WeakTicket(ticket))
        return .render(ticket)
    }
    func retain(_ presentation: DiagramPresentation, key: Key) {
        entries[key] = presentation
        held.removeAll { $0.value == nil }; held.append(WeakPresentation(presentation, key: key))
    }
    func evict(_ presentation: DiagramPresentation) {
        entries = entries.filter { $0.value !== presentation }
    }
    func revokeContents() {
        for item in held { item.value?.revoke() }
        entries = [:]; held = []
        let current = work.compactMap(\.value)
        work = []
        for ticket in current { ticket.cancelAndNotify() }
    }
}
