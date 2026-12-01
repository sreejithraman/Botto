import SwiftUI
import BottoCore

/// What the sidebar needs while the rail morphs into it: each Pinned row starts at its rail icon and glides home,
/// name and icon together, while everything else arrives as the surface widens.
struct T3SidebarMorph {
    /// Row icons report where they rest, in the shell's own space.
    static var space: NamedCoordinateSpace { .named("t3-space-rail") }

    struct Row {
        /// How far the row still sits from its resting place.
        let offset: CGSize
        let iconScale: CGFloat
        let labelOpacity: Double
    }

    let rows: [String: Row]
    let restOpacity: Double
    let report: @MainActor (String, CGRect) -> Void
    /// Where the sidebar's scrolling list shows its rows.
    let reportViewport: @MainActor (CGRect) -> Void
}

extension EnvironmentValues {
    @Entry var t3SidebarMorph: T3SidebarMorph?
}

/// Where each pin's rail tile and sidebar row icon sit. Kept outside state: they only matter when a morph starts,
/// and a row that moves during a morph must not overwrite its resting place.
@MainActor private final class T3PinIconFrames {
    var rows: [String: CGRect] = [:]
    var tiles: [String: CGRect] = [:]
    var listViewport: CGRect?
    /// Which transition holds the frames; a finished transition releases them only if no newer one started.
    var transition = 0
    var locked = false
}

/// How the shell holds spaces at a width: iPhone's tab bar, or the iPad's rail with its sidebar over or beside the content.
enum T3ShellLayout: Equatable {
    case tabs
    case rail(pushes: Bool)

    init(idiom: UIUserInterfaceIdiom, width: CGFloat) {
        guard idiom == .pad, width >= T3SpaceRailMetrics.railWidth else { self = .tabs; return }
        self = .rail(pushes: width >= T3SpaceRailMetrics.pushWidth)
    }
}

/// The iPad rail and sidebar at touch sizes: every target 44 pt or more.
enum T3SpaceRailMetrics {
    static let icon: CGFloat = 40
    static let item: CGFloat = 52
    static let toggle: CGFloat = 48
    static let gap: CGFloat = 6
    static let rail: CGFloat = 64
    static let inset: CGFloat = 12
    static let side: CGFloat = 320
    static let radius: CGFloat = 32
    /// Narrower than this, as in Slide Over or a narrow split, an iPad shows the iPhone's tab bar.
    static let railWidth: CGFloat = 600
    /// Narrower than this, the open sidebar floats over the content instead of pushing it.
    static let pushWidth: CGFloat = 1000
    /// The content always keeps clear of the rail, so a finger never lands on both.
    static var reserve: CGFloat { rail + inset * 2 }
}

/// The iPad's shell, shared with Botto on the Mac: a floating rail centred on the left edge (the sidebar button,
/// the bot's face and pinned spaces) that widens in place into the sidebar and folds back.
/// Pins glide into their Pinned rows while the rest of the sidebar fades in; Reduce Motion crossfades instead.
/// From about 1000 pt the open sidebar pushes the content aside; narrower, it floats over a scrim.
/// Drop a Space on the rail to pin it there or move it; drag a pin off the rail to unpin it.
struct T3SpaceRailShell<Content: View, Sidebar: View>: View {
    let store: AppStore
    @Binding var open: Bool
    /// The space the content shows, if any.
    let shownID: String?
    /// The space on its way in. Its pin shows progress and the other pins wait, as the sidebar's rows do.
    let openingID: String?
    let onOpen: (T3ChannelSummary) -> Void
    let onUnpin: (T3ChannelSummary) -> Void
    let onPinDrop: (String, T3PinDrop) -> Void
    @ViewBuilder let content: () -> Content
    @ViewBuilder let sidebar: () -> Sidebar

    private typealias Metrics = T3SpaceRailMetrics

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.t3AccessibilityPrefix) private var accessibilityPrefix
    @State private var progress: CGFloat = 0
    @State private var morphing = false
    /// Home, Spaces and the foot run on their own clock: they wait for the pins to land, and leave before they set off back.
    @State private var restShown: Double = 0
    @State private var rowIcons = T3PinIconFrames()
    @State private var railTiles = T3SpaceDropFrames()
    private let drag = T3SpaceDrag.shared

    var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            let pins = railItems
            let rail = railRect(count: pins.count, in: size)
            let side = CGRect(x: Metrics.inset, y: Metrics.inset, width: Metrics.side, height: size.height - Metrics.inset * 2)
            let overlay = T3ShellLayout(idiom: .pad, width: size.width) != .rail(pushes: true)
            let p = progress
            ZStack(alignment: .topLeading) {
                content()
                    .environment(\.t3RailTakesDrops, true)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    // A pin dragged off the rail and let go over the content comes unpinned; the strip beside
                    // the rail takes nothing, so a near miss stays pinned.
                    .onDrop(of: [.bottoSpace], delegate: T3SpaceDropDelegate(
                        drag: drag, isEnabled: !open && drag.source == .rail,
                        target: { _ in .init(place: .outside) }, perform: { id, _ in onPinDrop(id, .unpin) }))
                    .padding(.leading, overlay ? Metrics.reserve
                             // Reduce Motion moves nothing: a pushed conversation takes its new width at once.
                             : reduceMotion ? (open ? Metrics.side + Metrics.inset * 2 : Metrics.reserve)
                             : lerp(Metrics.reserve, Metrics.side + Metrics.inset * 2, p))
                    .accessibilityHidden(open && overlay)
                if overlay {
                    Color.black.opacity(0.14 * p)
                        .ignoresSafeArea()
                        .allowsHitTesting(open)
                        .onTapGesture { setOpen(false) }
                        .accessibilityHidden(true)
                }
                edgeSwipe
                skin(rail: rail, side: side, p: p)
                let travellers = travellingPins(rail: rail, side: side)
                sidebarLayer(rail: rail, side: side, p: p, travellers: travellers)
                railLayer(pins, rect: rail, p: p, travellers: travellers)
            }
            .coordinateSpace(T3SidebarMorph.space)
        }
        .onChange(of: open) { _, open in morph(to: open) }
        // Switching motion modes mid-transition lands it where it was going.
        .onChange(of: reduceMotion) { _, _ in settle() }
        .onAppear { progress = open ? 1 : 0; restShown = open ? 1 : 0 }
    }

    // MARK: Parts

    private var railItems: [T3ChannelSummary] {
        let shelf = T3ChatShelf.spaces(store.t3Channels)
        return (shelf.main.map { [$0] } ?? []) + shelf.pinned
    }

    /// One surface: a rounded rail that widens into a rounded panel. Its corner radius never changes.
    @ViewBuilder private func skin(rail: CGRect, side: CGRect, p: CGFloat) -> some View {
        let shape = RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous)
        if reduceMotion {
            ZStack(alignment: .topLeading) {
                panel(shape).frame(width: rail.width, height: rail.height).offset(x: rail.minX, y: rail.minY).opacity(1 - p)
                panel(shape).frame(width: side.width, height: side.height).offset(x: side.minX, y: side.minY).opacity(p)
            }
            .allowsHitTesting(false)
        } else {
            let frame = lerp(rail, side, p)
            panel(shape).frame(width: frame.width, height: frame.height).offset(x: frame.minX, y: frame.minY)
                .allowsHitTesting(false)
        }
    }

    private func panel(_ shape: RoundedRectangle) -> some View {
        shape.fill(Color(uiColor: .secondarySystemGroupedBackground))
            .overlay { shape.strokeBorder(Color.primary.opacity(colorScheme == .dark ? 0.1 : 0.06), lineWidth: 0.5) }
            .shadow(color: .black.opacity(colorScheme == .dark ? 0.5 : 0.14), radius: 18, y: 8)
    }

    /// The sidebar keeps its full layout and shows through the surface as it widens.
    private func sidebarLayer(rail: CGRect, side: CGRect, p: CGFloat, travellers: [String: CGRect]) -> some View {
        let frame = reduceMotion ? side : lerp(rail, side, p)
        return sidebar()
            .environment(\.t3SidebarMorph, sidebarMorph(travellers: travellers, p: p))
            .frame(width: side.width, height: side.height)
            .mask(alignment: .topLeading) {
                RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous)
                    .frame(width: frame.width, height: frame.height)
                    .offset(x: frame.minX - side.minX, y: frame.minY - side.minY)
            }
            .clipShape(RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
            .opacity(reduceMotion ? p : (open || morphing ? 1 : 0))
            // Padding, not an offset: drag and drop find their views where layout puts them.
            .padding(.leading, side.minX).padding(.top, side.minY)
            .allowsHitTesting(open && !morphing)
            // VoiceOver meets the sidebar once it has arrived, and the rail once it is back.
            .accessibilityHidden(!open || morphing)
            .accessibilityAction(.escape) { setOpen(false) }
    }

    /// The pins that travel: those whose rail tile and sidebar row both sit in view, by where each starts.
    /// A pin without a row to fly to, as during a search or when scrolled out of sight, fades with the rail instead.
    private func travellingPins(rail: CGRect, side: CGRect) -> [String: CGRect] {
        guard morphing, !reduceMotion else { return [:] }
        var pins: [String: CGRect] = [:]
        // Only what each scroll view shows counts: the rail's pins scroll under its toggle, the sidebar's rows under its top.
        let tiles = CGRect(x: rail.minX, y: railIconsTop(rail), width: rail.width, height: rail.maxY - Metrics.gap - railIconsTop(rail))
        let rows = rowIcons.listViewport ?? side
        for (id, tile) in rowIcons.tiles where !tile.isNull && tiles.contains(CGPoint(x: tile.midX, y: tile.midY)) {
            // The row travels inside the sidebar's list, so it must start and end where the list shows it.
            guard rows.contains(CGPoint(x: tile.midX, y: tile.midY)),
                  let row = rowIcons.rows[id], !row.isNull, rows.contains(CGPoint(x: row.midX, y: row.midY)) else { continue }
            pins[id] = tile
        }
        return pins
    }

    /// While morphing, each travelling Pinned row is drawn from its rail tile's place and size toward its own.
    private func sidebarMorph(travellers: [String: CGRect], p: CGFloat) -> T3SidebarMorph {
        var rows: [String: T3SidebarMorph.Row] = [:]
        for (id, tile) in travellers {
            guard let rest = rowIcons.rows[id] else { continue }
            // Row icons are drawn at 30 (the face) and 26 (a tile).
            let size: CGFloat = railItems.first { $0.id == id }?.isMain == true ? 30 : 26
            rows[id] = .init(offset: CGSize(width: (tile.midX - rest.midX) * (1 - p), height: (tile.midY - rest.midY) * (1 - p)),
                             iconScale: lerp(Metrics.icon / size, 1, p), labelOpacity: p)
        }
        return T3SidebarMorph(rows: rows, restOpacity: morphing && !reduceMotion ? restShown : 1, report: { [rowIcons] id, frame in
            if !rowIcons.locked { rowIcons.rows[id] = frame }
        }, reportViewport: { [rowIcons] frame in
            if !rowIcons.locked { rowIcons.listViewport = frame }
        })
    }

    private func railLayer(_ pins: [T3ChannelSummary], rect: CGRect, p: CGFloat, travellers: [String: CGRect]) -> some View {
        VStack(spacing: Metrics.gap) {
            // The one ⌃⌘S: this button stays mounted, open or not, so it toggles.
            Button(open ? "Hide sidebar" : "Show sidebar", systemImage: "sidebar.left") { setOpen(!open) }
                .labelStyle(.iconOnly).font(.title3).foregroundStyle(.secondary)
                .frame(width: Metrics.item, height: Metrics.toggle).contentShape(Rectangle())
                .keyboardShortcut("s", modifiers: [.control, .command])
                .accessibilityIdentifier("\(accessibilityPrefix)-rail-show-sidebar")
            Rectangle().fill(.separator).frame(width: 28, height: 1).accessibilityHidden(true)
            ScrollView(.vertical) {
                VStack(spacing: Metrics.gap) {
                    ForEach(pins) { channel in railItem(channel, travels: travellers[channel.id] != nil) }
                }
            }
            .scrollBounceBehavior(.basedOnSize)
            .scrollIndicators(.hidden)
        }
        .padding(.vertical, Metrics.gap)
        .frame(width: rect.width, height: rect.height, alignment: .top)
        .coordinateSpace(T3SpaceDropFrames.space)
        .overlay(alignment: .top) { railDropLine(pins) }
        .onDrop(of: [.bottoSpace], delegate: T3SpaceDropDelegate(
            drag: drag, isEnabled: !open && !morphing, target: railDropTarget, perform: railDrop))
        .padding(.leading, rect.minX).padding(.top, rect.minY)
        .opacity(reduceMotion ? 1 - p : max(0, 1 - p * 2.5))
        .allowsHitTesting(!open && !morphing)
        .accessibilityHidden(open || morphing)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Pinned spaces")
    }

    private func railItem(_ channel: T3ChannelSummary, travels: Bool) -> some View {
        let isMain = channel.isMain
        let selected = shownID == channel.id
        return Button { onOpen(channel) } label: {
            railIcon(channel, size: Metrics.icon, selected: selected)
                .frame(width: Metrics.item, height: Metrics.item)
                .background(selected ? BottoTheme.selection : .clear,
                            in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay {
                    if openingID == channel.id {
                        ProgressView().controlSize(.small)
                            .frame(width: Metrics.icon, height: Metrics.icon)
                            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }
                .overlay(alignment: .topTrailing) {
                    if channel.needsYou {
                        Circle().fill(BottoTheme.action).frame(width: 11, height: 11)
                            .overlay { Circle().strokeBorder(Color(uiColor: .secondarySystemGroupedBackground), lineWidth: 2) }
                            .padding(3)
                    }
                }
                // Its Pinned row travels in its place meanwhile.
                .opacity(travels ? 0 : 1)
                .contentShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .onGeometryChange(for: CGRect.self) { $0.frame(in: T3SidebarMorph.space) } action: { frame in
                    if !rowIcons.locked { rowIcons.tiles[channel.id] = frame }
                }
                .onDisappear { if !rowIcons.locked { rowIcons.tiles[channel.id] = nil } }
                .onGeometryChange(for: CGRect.self) { $0.frame(in: T3SpaceDropFrames.space) } action: { railTiles.rows[channel.id] = $0 }
                .opacity(drag.isTargeting(channel.id) ? 0.38 : 1)
        }
        .buttonStyle(.plain)
        .disabled(openingID != nil)
        .hoverEffect(.highlight)
        .modifier(RailDrag(enabled: !isMain, channel: channel, drag: drag))
        // The menu lifts the Space, so a finger that moves on carries it in any direction.
        .contextMenu {
            Button("Open", systemImage: "arrow.up.right") { onOpen(channel) }
            if !isMain {
                Button("Unpin", systemImage: "pin.slash") { onUnpin(channel) }
            }
        } preview: {
            railIcon(channel, size: Metrics.icon).padding(10)
        }
        .accessibilityLabel(isMain ? String(localized: "\(channel.displayTitle), main space") : channel.displayTitle)
        .accessibilityValue(channel.needsYou ? String(localized: "Needs you") : "")
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityIdentifier(isMain ? "\(accessibilityPrefix)-rail-main" : "\(accessibilityPrefix)-rail-\(channel.id)")
        .accessibilityActions {
            let pins = T3ChatShelf.spaces(store.t3Channels).pinned.map(\.id)
            if let up = T3PinDrop.step(channel.id, by: -1, among: pins) {
                Button("Move up") { onPinDrop(channel.id, up) }
            }
            if let down = T3PinDrop.step(channel.id, by: 1, among: pins) {
                Button("Move down") { onPinDrop(channel.id, down) }
            }
        }
    }

    // MARK: Drop

    /// The gap among the other pins a drop at this point fills. Main leads the rail, so a drop above it lands first.
    private func railDropTarget(_ point: CGPoint) -> T3SpaceDrag.Target? {
        guard let id = drag.id, let dragged = store.t3Channels.first(where: { $0.id == id }),
              !dragged.isMain, !dragged.isArchived else { return nil }
        let others = T3ChatShelf.spaces(store.t3Channels).pinned.map(\.id).filter { $0 != id }
        return .init(place: .rail, slot: T3PinDrop.slot(at: point.y, among: others.map { railTiles.frame($0) }))
    }

    private func railDrop(_ id: String, _ target: T3SpaceDrag.Target) {
        let pins = T3ChatShelf.spaces(store.t3Channels).pinned.map(\.id)
        if let drop = T3PinDrop.place(id, at: target.slot, among: pins) { onPinDrop(id, drop) }
    }

    @ViewBuilder private func railDropLine(_ pins: [T3ChannelSummary]) -> some View {
        if let target = drag.target, target.place == .rail, let id = drag.id {
            let others = pins.filter { !$0.isMain && $0.id != id }.map { railTiles.frame($0.id) }
            let lead = pins.first { $0.isMain }.flatMap { railTiles.frame($0.id) }
            let after = others.indices.contains(target.slot) ? others[target.slot] : nil
            // Pins can change under a drag, so the saved gap may lie past the current ones.
            let previous = min(target.slot, others.count) - 1
            let before = previous >= 0 ? others[previous] : lead
            if let y = after.map({ $0.minY - Metrics.gap / 2 }) ?? before.map({ $0.maxY + Metrics.gap / 2 }) {
                T3DropLine().frame(width: 36).offset(y: y - 1.5)
            }
        }
    }

    @ViewBuilder private func railIcon(_ channel: T3ChannelSummary, size: CGFloat, selected: Bool = false) -> some View {
        if channel.isMain {
            BotAvatar(profile: store.primaryT3Bot ?? BotProfile(id: "t3-waking", name: ""), size: size,
                      presentation: store.link == .offline ? .offline : .idle)
                .frame(width: size, height: size)
        } else {
            SpaceIconTile(presentation: SpaceIconPresentation(channel), size: size, selected: selected)
        }
    }

    /// A swipe in from the left edge opens the sidebar.
    private var edgeSwipe: some View {
        Color.clear.frame(width: 20).frame(maxHeight: .infinity).contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 12, coordinateSpace: .global).onEnded { value in
                let dx = value.translation.width, dy = value.translation.height
                if dx > 24, dx > abs(dy) * 1.5 { setOpen(true) }
            })
            .allowsHitTesting(!open)
            .accessibilityHidden(true)
    }

    // MARK: Geometry

    /// The rail is as tall as its items and centred on the left edge; a tall set of pins scrolls inside it.
    private func railRect(count: Int, in size: CGSize) -> CGRect {
        let items = CGFloat(count) * Metrics.item + CGFloat(max(0, count - 1)) * Metrics.gap
        let height = min(Metrics.gap * 4 + Metrics.toggle + 1 + items, size.height - Metrics.inset * 2)
        return CGRect(x: Metrics.inset, y: ((size.height - height) / 2).rounded(), width: Metrics.rail, height: height)
    }

    /// Where the rail's scrolling pins begin, below its padding, the sidebar button and the separator.
    private func railIconsTop(_ rail: CGRect) -> CGFloat {
        rail.minY + Metrics.gap * 3 + Metrics.toggle + 1
    }

    // MARK: Motion

    private func setOpen(_ value: Bool) {
        guard value != open else { return }
        if value { BottoHaptics.shared.play(.surface) }
        open = value
    }

    private func morph(to open: Bool) {
        let target: CGFloat = open ? 1 : 0
        rowIcons.transition += 1
        let transition = rowIcons.transition
        guard progress != target else { return settle() }
        if reduceMotion {
            morphing = false
            rowIcons.locked = false
            restShown = target
            withAnimation(.easeInOut(duration: 0.2)) { progress = target } completion: { finish(transition) }
            return
        }
        morphing = true
        rowIcons.locked = true
        // Draw the rows at their starting places first, so the spring has somewhere to carry them from.
        DispatchQueue.main.async {
            guard rowIcons.transition == transition else { return }
            withAnimation(open ? .easeOut(duration: 0.16).delay(0.22) : .easeOut(duration: 0.08)) {
                restShown = open ? 1 : 0
            }
            withAnimation(.spring(duration: 0.35, bounce: 0)) {
                progress = target
            } completion: { finish(transition) }
        }
    }

    /// The end of a transition, unless a newer one has taken over: nothing travels, the frames are free,
    /// and VoiceOver moves to whichever of the rail or the sidebar is now showing.
    private func finish(_ transition: Int) {
        guard rowIcons.transition == transition else { return }
        morphing = false
        rowIcons.locked = false
        UIAccessibility.post(notification: .screenChanged, argument: nil)
    }

    /// Lands any transition where it was going at once, as when Reduce Motion changes mid-way.
    private func settle() {
        rowIcons.transition += 1
        morphing = false
        rowIcons.locked = false
        restShown = open ? 1 : 0
        progress = open ? 1 : 0
    }
}

/// A rail pin lifts off to move along the rail or, let go over the content, to unpin.
private struct RailDrag: ViewModifier {
    let enabled: Bool
    let channel: T3ChannelSummary
    let drag: T3SpaceDrag

    func body(content: Content) -> some View {
        if enabled {
            content.onDrag { drag.provider(for: channel.id, from: .rail) } preview: { T3SpaceDragPreview(channel: channel) }
        } else {
            content
        }
    }
}

private func lerp(_ a: CGFloat, _ b: CGFloat, _ p: CGFloat) -> CGFloat { a + (b - a) * p }

private func lerp(_ a: CGRect, _ b: CGRect, _ p: CGFloat) -> CGRect {
    CGRect(x: lerp(a.minX, b.minX, p), y: lerp(a.minY, b.minY, p),
           width: lerp(a.width, b.width, p), height: lerp(a.height, b.height, p))
}
