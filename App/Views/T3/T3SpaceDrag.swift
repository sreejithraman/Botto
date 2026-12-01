import SwiftUI
import UniformTypeIdentifiers
import BottoCore

extension UTType {
    /// A Space carried by drag inside Botto. It never leaves the app.
    static let bottoSpace = UTType(exportedAs: "com.sree.botto.space")
}

/// What dropping a Space does to the pinned set. The Main Space never moves: it leads Pinned on its own.
enum T3PinDrop: Equatable {
    case pin(before: String?)
    case move(before: String?)
    case unpin

    /// Dropping `id` into the gap `slot` among the other pins (Main aside, in order) pins it there or moves it there.
    /// Nil when it would land where it already is.
    static func place(_ id: String, at slot: Int, among pins: [String]) -> T3PinDrop? {
        let others = pins.filter { $0 != id }
        let slot = min(max(slot, 0), others.count)
        let before = slot < others.count ? others[slot] : nil
        guard let index = pins.firstIndex(of: id) else { return .pin(before: before) }
        let next = index + 1 < pins.count ? pins[index + 1] : nil
        return next == before ? nil : .move(before: before)
    }

    /// The same move as a list's own reordering, where `destination` counts the pins before it is lifted.
    static func move(from source: Int, to destination: Int, among pins: [String]) -> T3PinDrop? {
        guard pins.indices.contains(source) else { return nil }
        return place(pins[source], at: destination > source ? destination - 1 : destination, among: pins)
    }

    /// One step up or down, as VoiceOver's Move up and Move down offer.
    static func step(_ id: String, by offset: Int, among pins: [String]) -> T3PinDrop? {
        guard let index = pins.firstIndex(of: id), pins.indices.contains(index + offset) else { return nil }
        return place(id, at: index + offset, among: pins)
    }

    /// The gap a drop at `y` fills, given the other pins' frames in order. A lazy list measures only the rows it
    /// shows, so an unmeasured pin (nil) sits beyond the shown ones: the gap is before the first shown pin whose
    /// middle is below `y`, else just after the last shown one.
    static func slot(at y: CGFloat, among frames: [CGRect?]) -> Int {
        if let below = frames.firstIndex(where: { $0.map { y < $0.midY } ?? false }) { return below }
        return frames.lastIndex { $0 != nil }.map { $0 + 1 } ?? frames.count
    }

    /// The pin order once this drop lands, Main aside.
    func applied(to pins: [String], moving id: String) -> [String] {
        var order = pins.filter { $0 != id }
        switch self {
        case .unpin: return order
        case .pin(let before), .move(let before):
            order.insert(id, at: before.flatMap { order.firstIndex(of: $0) } ?? order.endIndex)
            return order
        }
    }
}

/// The one Space a person is dragging, and where it would land. Botto has a single window, so one drag at a time.
@MainActor @Observable final class T3SpaceDrag {
    enum Source { case rail, sidebar, home }
    enum Place: Equatable { case rail, pinned, spaces, outside }
    struct Target: Equatable {
        let place: Place
        var slot = 0
    }

    static let shared = T3SpaceDrag()

    private(set) var id: String?
    private(set) var source: Source?
    /// Set while the drag hovers a place that takes it; it draws the drop line and fades the lifted Space.
    var target: Target?

    /// Starts a drag. Nothing tells a view when a drag is let go over nothing, so each new drag replaces the last.
    func provider(for id: String, from source: Source) -> NSItemProvider {
        self.id = id
        self.source = source
        target = nil
        let provider = NSItemProvider()
        provider.registerDataRepresentation(forTypeIdentifier: UTType.bottoSpace.identifier, visibility: .ownProcess) { done in
            done(Data(id.utf8), nil)
            return nil
        }
        return provider
    }

    func isTargeting(_ id: String) -> Bool { self.id == id && target != nil }

    /// Takes the landing place and ends the drag.
    func land() -> (id: String, target: Target)? {
        defer { id = nil; source = nil; target = nil }
        guard let id, let target else { return nil }
        return (id, target)
    }
}

/// A place that takes a dragged Space, worked out from where the finger is.
struct T3SpaceDropDelegate: DropDelegate {
    let drag: T3SpaceDrag
    let isEnabled: Bool
    /// Where a drop at this point would land, or nil when it lands nowhere here.
    let target: (CGPoint) -> T3SpaceDrag.Target?
    let perform: (String, T3SpaceDrag.Target) -> Void

    func validateDrop(info: DropInfo) -> Bool {
        isEnabled && drag.id != nil && info.hasItemsConforming(to: [.bottoSpace])
    }

    func dropEntered(info: DropInfo) { update(info) }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        update(info)
        return DropProposal(operation: drag.target == nil ? .cancel : .move)
    }

    func dropExited(info: DropInfo) {
        drag.target = nil
    }

    func performDrop(info: DropInfo) -> Bool {
        update(info)
        guard let landing = drag.land() else { return false }
        perform(landing.id, landing.target)
        return true
    }

    private func update(_ info: DropInfo) {
        let next = isEnabled ? target(info.location) : nil
        if drag.target != next { drag.target = next }
    }
}

/// What a lifted Space looks like under the finger: its icon and name on a small card.
struct T3SpaceDragPreview: View {
    let channel: T3ChannelSummary

    var body: some View {
        HStack(spacing: 10) {
            SpaceIconTile(presentation: SpaceIconPresentation(channel), size: 28)
            Text(channel.displayTitle).font(.body.weight(.semibold)).foregroundStyle(BottoTheme.ink).lineLimit(1)
        }
        .padding(.leading, 8).padding(.trailing, 14).padding(.vertical, 8)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

/// The line that shows where a dragged Space will land.
struct T3DropLine: View {
    var body: some View {
        Capsule().fill(BottoTheme.action).frame(height: 3).allowsHitTesting(false).accessibilityHidden(true)
    }
}

extension AppStore {
    /// Writes a drop to the host: pins and moves go into T3's shared pin order, so other clients see them.
    /// Writes take turns, each waiting until the host's pinned order changes, so the next one plans from what it wrote.
    func applyPinDrop(_ drop: T3PinDrop, to id: String) async throws {
        try await T3PinWrites.shared.run { [self] in
            // Read the Space again as it lands: another client may have archived, pinned or unpinned it meanwhile.
            var pins: [String] { T3ChatShelf.spaces(t3Channels).pinned.map(\.id) }
            guard let space = t3Channels.first(where: { $0.id == id }), !space.isMain, !space.isArchived else { return }
            // A neighbour unpinned meanwhile leaves the end of the order.
            let before: (String?) -> String? = { $0.flatMap { pins.contains($0) ? $0 : nil } }
            let write: T3PinDrop
            switch drop {
            case .pin(let next) where !space.isPinned: write = .pin(before: before(next))
            case .move(let next) where space.isPinned: write = .move(before: before(next))
            case .unpin where space.isPinned: write = .unpin
            default: return
            }
            // A move whose neighbour left may now land where the Space already is; the host would see no change.
            if case .move = write, write.applied(to: pins, moving: id) == pins { return }
            let expected = write.applied(to: pins, moving: id)
            switch write {
            case .pin(let next): try await pinT3Channel(threadID: id, before: next)
            case .move(let next): try await moveT3PinnedChannel(threadID: id, before: next)
            case .unpin: try await setT3ChannelPinned(threadID: id, pinned: false)
            }
            // The host answers before its new order comes back, and a write can take several commands. The next write
            // must plan from this one's end, so wait for that: the pin itself lands last, and a move's whole order.
            var landed: Bool {
                switch write {
                case .pin: t3Channels.first { $0.id == id }?.isPinned == true
                case .unpin: t3Channels.first { $0.id == id }?.isPinned != true
                case .move: pins == expected
                }
            }
            for _ in 0..<100 {
                if landed { return }
                try await Task.sleep(for: .milliseconds(50))
            }
            throw T3PinWriteUnconfirmed()
        }
    }
}

/// The host took a pin change but its new order hasn't come back.
struct T3PinWriteUnconfirmed: LocalizedError {
    var errorDescription: String? {
        String(localized: "Your pinned Spaces are taking a while to update. If their order looks wrong, try again.")
    }
}

/// Pin writes, one at a time across the app. When one can't confirm its result, those already waiting behind it
/// stop rather than plan from an order nobody has seen.
@MainActor final class T3PinWrites {
    static let shared = T3PinWrites()
    private var tail: Task<Void, Never>?
    private var epoch = 0

    func run(_ write: @escaping @MainActor () async throws -> Void) async throws {
        let previous = tail
        let queuedIn = epoch
        let current = Task { @MainActor in
            await previous?.value
            guard queuedIn == epoch else { throw T3PinWriteUnconfirmed() }
            try Task.checkCancellation()
            do { try await write() } catch let error as T3PinWriteUnconfirmed { epoch += 1; throw error }
        }
        tail = Task { _ = await current.result }
        try await withTaskCancellationHandler { try await current.value } onCancel: { current.cancel() }
    }
}

/// Where droppable rows sit, in the view that takes the drop. Kept outside state: only a drag reads them.
@MainActor final class T3SpaceDropFrames {
    nonisolated static var space: NamedCoordinateSpace { .named("t3-space-drop") }
    /// Where the Archived group starts and where Spaces ends; a drop past either is no unpin.
    static let archived = "#archived"
    static let spacesEnd = "#spaces-end"
    var rows: [String: CGRect] = [:]

    func frame(_ id: String) -> CGRect? {
        rows[id].flatMap { $0.isNull ? nil : $0 }
    }
}

extension EnvironmentValues {
    /// Whether this content sits beside the iPad's rail, which takes Spaces dropped on it.
    @Entry var t3RailTakesDrops = false
}
