import SwiftUI
import BottoCore

/// Botto's spaces: Pinned (the main one first), then the rest, plus one search over spaces and files.
/// Spaces are lasting places, so they carry plain names and are never grouped or expired by age.
/// The iPhone shows it as the edge panel; the iPad's rail opens into it as the sidebar.
struct T3ChatsDrawer: View {
    enum Style { case panel, sidebar }

    let store: AppStore
    let outputs: T3OutputsModel
    let openingChatID: String?
    @Binding var error: String?
    let isExposed: Bool
    let onOpen: (T3ChannelSummary) -> Void
    let onNewSpace: () -> Void
    let onOpenFile: (T3OutputFile) -> Void
    let onBotto: () -> Void
    let onSettings: () -> Void
    let onClose: () -> Void
    var style: Style = .panel
    /// The sidebar's Home row: the new-space page, with what happened while you were away.
    var onHome: (() -> Void)?
    var homeSelected = false

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.t3AccessibilityPrefix) private var accessibilityPrefix
    @Environment(\.t3SidebarMorph) private var morph
    @FocusState private var searching: Bool
    @State private var query = ""
    @State private var showsArchived = false
    @State private var changing: Set<String> = []
    @State private var renaming: T3ChannelSummary?
    @State private var renameText = ""
    @State private var changingIcon: String?
    @State private var connectionRequested = false
    @State private var dropFrames = T3SpaceDropFrames()
    private let drag = T3SpaceDrag.shared

    var body: some View {
        VStack(spacing: 0) {
            Group {
                if store.isDemo { DemoBanner() }
                top
            }
            .opacity(morph?.restOpacity ?? 1)
            if connectionRequested, !store.isConnected {
                ConnectionStatusView(store: store).padding(.horizontal, 16).padding(.bottom, 8)
            }
            if let error {
                InlineNotice(message: error) { self.error = nil }.padding(.horizontal, 16).padding(.bottom, 8)
            }
            list
            foot.opacity(morph?.restOpacity ?? 1)
        }
        .background(style == .panel ? BottoTheme.paper : .clear)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("t3-spaces-drawer")
        .alert("Rename space", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
            TextField("Name", text: $renameText)
            Button("Rename") { commitRename() }
            Button("Cancel", role: .cancel) { renaming = nil }
        }
        .sheet(item: Binding(get: { changingIcon.map(IconTarget.init) }, set: { changingIcon = $0?.id })) { target in
            SpaceIconPicker(store: store, spaceID: target.id)
        }
        .onChange(of: isExposed) { _, exposed in
            if !exposed { searching = false; changingIcon = nil }
        }
        .onChange(of: store.isConnected) { _, connected in if connected { connectionRequested = false } }
        .onChange(of: store.configuration?.id) { _, _ in
            query = ""; showsArchived = false; changing = []; renaming = nil; changingIcon = nil; connectionRequested = false
        }
    }

    // MARK: Search

    private var search: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.tertiary).accessibilityHidden(true)
            TextField("Search spaces and files", text: $query)
                .focused($searching)
                .submitLabel(.search)
                .autocorrectionDisabled()
                .accessibilityIdentifier("\(accessibilityPrefix)-drawer-search")
            if !query.isEmpty {
                Button { query = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.tertiary)
                        .frame(width: 32, height: 32).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear search")
            }
        }
        .padding(.horizontal, 12).frame(minHeight: 44)
        .background(BottoTheme.surface, in: Capsule())
    }

    // MARK: Top

    /// The bot's name opens its page. The sidebar adds its hide button and Home.
    @ViewBuilder private var top: some View {
        HStack(spacing: 8) {
            Button { searching = false; onBotto() } label: {
                Text(store.primaryT3Bot?.name.isEmpty == false ? store.primaryT3Bot!.name : "Botto")
                    .font(.bottoRounded(style == .panel ? .largeTitle : .title2, weight: .bold))
                    .foregroundStyle(BottoTheme.ink).lineLimit(1)
                    .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("Open the bot’s page: personality, memory and routines.")
            .accessibilityIdentifier("t3-drawer-botto")
            Spacer(minLength: 0)
            if style == .sidebar {
                Button("Hide sidebar", systemImage: "sidebar.left") { searching = false; onClose() }
                    .labelStyle(.iconOnly).font(.title3).foregroundStyle(.secondary)
                    .frame(width: 52, height: 48).contentShape(Rectangle())
                    .accessibilityIdentifier("\(accessibilityPrefix)-sidebar-hide")
            }
        }
        .padding(.leading, 20).padding(.trailing, style == .sidebar ? 6 : 16).padding(.top, style == .sidebar ? 6 : 8)
        if style == .sidebar, let onHome {
            Button { searching = false; onHome() } label: {
                HStack(spacing: 12) {
                    Image(systemName: "house").font(.body.weight(.semibold)).frame(width: 34).accessibilityHidden(true)
                    Text("Home").font(.body.weight(.semibold))
                    Spacer(minLength: 4)
                    let waiting = store.t3Channels.count(where: \.needsYou)
                    if waiting > 0 {
                        Text(waiting, format: .number).font(.caption.weight(.bold)).foregroundStyle(BottoTheme.onAction)
                            .padding(.horizontal, 7).frame(minWidth: 20, minHeight: 20)
                            .background(BottoTheme.action, in: Capsule())
                            .accessibilityLabel("\(waiting) waiting on you")
                    }
                }
                .foregroundStyle(BottoTheme.ink)
                .padding(.horizontal, 12).frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                .background(homeSelected ? BottoTheme.selection : .clear, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.horizontal, 8)
            .accessibilityAddTraits(homeSelected ? .isSelected : [])
            .disabled(openingChatID != nil)
            .accessibilityIdentifier("\(accessibilityPrefix)-sidebar-home")
        }
    }

    // MARK: Foot

    /// Settings, one search over spaces and files, and a new space.
    private var foot: some View {
        HStack(spacing: 8) {
            Button("Settings", systemImage: "gearshape") { searching = false; onSettings() }
                .labelStyle(.iconOnly).font(.body).foregroundStyle(.secondary)
                .frame(width: 44, height: 44).background(BottoTheme.surface, in: Circle()).contentShape(Circle())
                .accessibilityIdentifier("\(accessibilityPrefix)-drawer-settings")
            search
            Button("New space", systemImage: "square.and.pencil") { searching = false; onNewSpace() }
                .labelStyle(.iconOnly).font(.body).foregroundStyle(BottoTheme.action)
                .frame(width: 44, height: 44).background(BottoTheme.surface, in: Circle()).contentShape(Circle())
                .disabled(openingChatID != nil)
                .accessibilityIdentifier("t3-drawer-new-space")
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .overlay(alignment: .top) { Rectangle().fill(.separator).frame(height: 0.5).padding(.horizontal, 12) }
    }

    // MARK: List

    @ViewBuilder private var list: some View {
        if style == .sidebar {
            // A plain stack: the rail's travelling icons need row positions that List cells don't report reliably.
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 2) { listContent }
                    .padding(.horizontal, 8).padding(.bottom, 8)
            }
            .scrollIndicators(.hidden)
            .refreshable { await refresh() }
            .onGeometryChange(for: CGRect.self) { $0.frame(in: T3SidebarMorph.space) } action: { morph?.reportViewport($0) }
            // Drop into Pinned to pin or reorder; drop a pin into Spaces to unpin it.
            .coordinateSpace(T3SpaceDropFrames.space)
            .overlay(alignment: .topLeading) { dropMarks }
            .onDrop(of: [.bottoSpace], delegate: T3SpaceDropDelegate(
                drag: drag, isEnabled: isExposed && query.isEmpty, target: dropTarget, perform: drop))
        } else {
            List { listContent }
                .listStyle(.plain)
                .listSectionSpacing(0)
                .scrollContentBackground(.hidden)
                .environment(\.defaultMinListRowHeight, 44)
                .refreshable { await refresh() }
        }
    }

    @ViewBuilder private var listContent: some View {
        if query.trimmingCharacters(in: .whitespaces).isEmpty {
            spaces
        } else {
            results(T3ChatShelf.search(query, spaces: store.t3Channels, files: outputs.outputs ?? []))
        }
    }

    private func refresh() async {
        await store.refresh()
        await outputs.load(store)
    }

    @ViewBuilder private var spaces: some View {
        let shelf = T3ChatShelf.spaces(store.t3Channels)
        let archived = shelf.archived
        if shelf.live.isEmpty {
            Text(emptyText).font(.subheadline).foregroundStyle(.secondary)
                .padding(.vertical, 24).listRowSeparator(.hidden).listRowBackground(Color.clear)
        }
        if shelf.main != nil || !shelf.pinned.isEmpty {
            Section {
                if let main = shelf.main { row(main) }
                let pins = shelf.pinned.map(\.id)
                ForEach(shelf.pinned) { row($0, pins: pins) }
                    // The iPhone panel reorders pins in place, as any list does; the iPad sidebar takes drops instead.
                    .onMove(perform: style == .panel ? { source, destination in
                        guard let from = source.first,
                              let move = T3PinDrop.move(from: from, to: destination, among: pins) else { return }
                        apply(move, to: pins[from])
                    } : nil)
            } header: { groupHeader(String(localized: "Pinned")) }
        }
        Section {
            ForEach(shelf.spaces) { row($0) }
            Button { searching = false; onNewSpace() } label: {
                HStack(spacing: 12) {
                    Image(systemName: "plus").font(.body.weight(.semibold)).foregroundStyle(.secondary)
                        .frame(width: 26, height: 26)
                        .background(BottoTheme.surface, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .frame(width: 34).accessibilityHidden(true)
                    Text("Create a space").font(.body.weight(.medium)).foregroundStyle(BottoTheme.ink)
                }
                .padding(.horizontal, 12)
                .frame(maxWidth: .infinity, minHeight: rowHeight, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .listRowSeparator(.hidden).listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 1, leading: 8, bottom: 1, trailing: 8))
            .opacity(morph?.restOpacity ?? 1)
            .disabled(openingChatID != nil)
            .accessibilityIdentifier("t3-drawer-create-space")
            .onGeometryChange(for: CGRect.self) { style == .sidebar ? $0.frame(in: T3SpaceDropFrames.space) : .null } action: {
                dropFrames.rows[T3SpaceDropFrames.spacesEnd] = $0
            }
            .onDisappear { dropFrames.rows[T3SpaceDropFrames.spacesEnd] = nil }
        } header: {
            if !shelf.spaces.isEmpty { groupHeader(String(localized: "Spaces")) }
        }
        if !archived.isEmpty {
            Section {
                Button {
                    withAnimation(.snappy(duration: 0.25)) { showsArchived.toggle() }
                } label: {
                    HStack(spacing: 6) {
                        Text(showsArchived ? "Hide archived" : "Archived")
                        Text(archived.count, format: .number).foregroundStyle(.tertiary)
                        Image(systemName: "chevron.down").font(.caption2.weight(.bold))
                            .rotationEffect(.degrees(showsArchived ? 0 : -90))
                    }
                    .font(.subheadline).foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .listRowSeparator(.hidden).listRowBackground(Color.clear)
                .accessibilityValue(showsArchived ? "Shown" : "Hidden")
                .accessibilityIdentifier("t3-archived-toggle")
                .onGeometryChange(for: CGRect.self) { style == .sidebar ? $0.frame(in: T3SpaceDropFrames.space) : .null } action: {
                    dropFrames.rows[T3SpaceDropFrames.archived] = $0
                }
                .onDisappear { dropFrames.rows[T3SpaceDropFrames.archived] = nil }
                if showsArchived { ForEach(archived) { row($0) } }
            }
        }
    }

    private var emptyText: String {
        if store.link == .connecting { return String(localized: "Waking up…") }
        if !store.isConnected { return String(localized: "Spaces appear when the host connects.") }
        return String(localized: "No spaces yet. Say hi to start one.")
    }

    @ViewBuilder private func results(_ results: T3ChatShelf.SearchResults) -> some View {
        if let error = outputs.error {
            Section {
                InlineNotice(message: error)
                Button("Retry files", systemImage: "arrow.clockwise") { Task { await outputs.load(store) } }
            }
        } else if results.isEmpty {
            Text("Nothing matches “\(query)”.").font(.subheadline).foregroundStyle(.secondary)
                .padding(.vertical, 24).listRowSeparator(.hidden).listRowBackground(Color.clear)
        }
        if !results.spaces.isEmpty {
            Section { ForEach(results.spaces) { row($0) } } header: { groupHeader(String(localized: "Spaces")) }
        }
        if !results.files.isEmpty {
            Section {
                ForEach(results.files) { file in
                    Button { searching = false; onOpenFile(file) } label: {
                        HStack(spacing: 12) {
                            T3OutputThumbnail(output: file, model: outputs, store: store, width: 30)
                            Text(file.name).font(.body).foregroundStyle(BottoTheme.ink)
                                .lineLimit(2).truncationMode(.middle)
                            Spacer(minLength: 0)
                        }
                        .frame(minHeight: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .listRowSeparator(.hidden).listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 6, leading: 20, bottom: 6, trailing: 16))
                    .accessibilityLabel("File \(file.name)")
                }
            } header: { groupHeader(String(localized: "Made by Botto")) }
        }
    }

    private func groupHeader(_ title: String) -> some View {
        Text(title).font(.footnote.weight(.medium)).foregroundStyle(.tertiary).textCase(nil)
            .opacity(morph?.restOpacity ?? 1)
            .padding(style == .sidebar ? EdgeInsets(top: 14, leading: 12, bottom: 4, trailing: 8) : EdgeInsets())
            .listRowInsets(EdgeInsets(top: 12, leading: 20, bottom: 4, trailing: 16))
            .accessibilityAddTraits(.isHeader)
    }

    private var rowHeight: CGFloat { style == .sidebar ? 48 : 44 }

    /// `pins` orders the Pinned rows, Main aside, so a pin can step up or down; other rows pass none.
    private func row(_ channel: T3ChannelSummary, pins: [String] = []) -> some View {
        let selected = store.selectedT3ChannelID == channel.id && !homeSelected
        let isMain = channel.isMain && !channel.isArchived
        let busy = openingChatID == channel.id || changing.contains(channel.id)
        let accessibilityText = dynamicTypeSize.isAccessibilitySize
        let tracked = (isMain || (channel.isPinned && !channel.isArchived)) && query.isEmpty
        let travel = tracked ? morph?.rows[channel.id] : nil
        let measured = style == .sidebar && !channel.isArchived && query.isEmpty
        return Button { searching = false; onOpen(channel) } label: {
            HStack(spacing: 12) {
                icon(channel, isMain: isMain, tracked: tracked)
                    .scaleEffect(travel?.iconScale ?? 1)
                Group {
                Text(channel.displayTitle)
                    .font(isMain ? .bottoRounded(.body, weight: .bold) : .body.weight(channel.isUnread ? .semibold : .medium))
                    .foregroundStyle(channel.isArchived ? Color.secondary : BottoTheme.ink)
                    .lineLimit(accessibilityText ? 3 : 1)
                Spacer(minLength: 4)
                if busy {
                    ProgressView().controlSize(.small)
                } else if let status = status(channel, isMain: isMain) {
                    Text(status.text).font(.caption.weight(status.attention ? .semibold : .regular))
                        .foregroundStyle(status.attention ? BottoTheme.action : .secondary)
                        .lineLimit(1)
                } else if channel.isUnread {
                    Circle().fill(BottoTheme.action).frame(width: 8, height: 8).accessibilityHidden(true)
                }
                }
                .opacity(travel?.labelOpacity ?? 1)
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: rowHeight, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(selected ? BottoTheme.selection : .clear).opacity(travel?.labelOpacity ?? 1))
            .contentShape(Rectangle())
            // On the iPad, a Pinned row glides in from its rail icon as the rail opens.
            .offset(travel?.offset ?? .zero)
            .opacity(tracked ? 1 : morph?.restOpacity ?? 1)
        }
        .buttonStyle(.plain)
        .disabled(openingChatID != nil)
        .opacity(drag.isTargeting(channel.id) ? 0.38 : 1)
        // Pinned rows place a drop's gap; live Spaces rows show where Spaces is when Create a space is out of view.
        .onGeometryChange(for: CGRect.self) { measured ? $0.frame(in: T3SpaceDropFrames.space) : .null } action: {
            dropFrames.rows[channel.id] = $0
        }
        // A lazy list unloads rows it scrolls away; their last places would mislead a drop.
        .onDisappear { dropFrames.rows[channel.id] = nil }
        .modifier(SidebarDrag(enabled: style == .sidebar && !isMain && !channel.isArchived && query.isEmpty,
                              channel: channel, drag: drag))
        .accessibilityActions {
            if let up = T3PinDrop.step(channel.id, by: -1, among: pins) {
                Button("Move up") { apply(up, to: channel.id) }
            }
            if let down = T3PinDrop.step(channel.id, by: 1, among: pins) {
                Button("Move down") { apply(down, to: channel.id) }
            }
        }
        .listRowSeparator(.hidden)
        .listRowBackground(Color.clear)
        .listRowInsets(EdgeInsets(top: 1, leading: 8, bottom: 1, trailing: 8))
        .accessibilityElement(children: .combine)
        .accessibilityValue(accessibilityValue(channel, selected: selected))
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityIdentifier(isMain ? "t3-main-space" : "t3-space-\(channel.id)")
        .swipeActions(edge: .leading, allowsFullSwipe: true) {
            if !channel.isArchived, !isMain {
                Button(channel.isPinned ? "Unpin" : "Pin", systemImage: channel.isPinned ? "pin.slash" : "pin") {
                    togglePin(channel)
                }
                .tint(BottoTheme.action)
            }
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: !isMain) {
            // The main space stays; it can only be renamed.
            if !isMain {
                Button(channel.isArchived ? "Unarchive" : "Archive",
                       systemImage: channel.isArchived ? "tray.and.arrow.up" : "archivebox") { toggleArchive(channel) }
                    .tint(.gray)
            }
            if !channel.isArchived {
                Button("Rename", systemImage: "pencil") { beginRename(channel) }.tint(.indigo)
            }
        }
        .modifier(SpaceMenu(lifts: style == .sidebar && !isMain, channel: channel) { menu(channel) })
    }

    /// Botto's own face marks its main space; other spaces show their icon or first letter.
    /// Pinned icons tell the iPad's rail where they rest, so their rows can glide there from the rail.
    @ViewBuilder private func icon(_ channel: T3ChannelSummary, isMain: Bool, tracked: Bool) -> some View {
        Group {
            if isMain {
                BotAvatar(profile: store.primaryT3Bot ?? BotProfile(id: "t3-waking", name: ""),
                          size: 30, presentation: store.link == .offline ? .offline : .idle)
            } else {
                SpaceIconTile(presentation: SpaceIconPresentation(channel), size: 26)
                    .opacity(channel.isArchived ? 0.55 : 1)
            }
        }
        .frame(width: 34, height: 34)
        // An untracked or departed row has nowhere for its pin to land, so its rail tile fades instead.
        .onGeometryChange(for: CGRect.self) { tracked ? $0.frame(in: T3SidebarMorph.space) : .null } action: { frame in
            morph?.report(channel.id, frame)
        }
        .onDisappear { morph?.report(channel.id, .null) }
        .accessibilityHidden(true)
    }

    /// The quiet word at a row's end: whether the space waits on you or Botto is at work in it.
    private func status(_ channel: T3ChannelSummary, isMain: Bool) -> (text: String, attention: Bool)? {
        if channel.isArchived { return nil }
        if channel.needsYou { return (String(localized: "Needs you"), true) }
        if channel.status == .working { return (String(localized: "working…"), true) }
        if isMain, !channel.isUnread { return (String(localized: "Main"), false) }
        return nil
    }

    private func accessibilityValue(_ channel: T3ChannelSummary, selected: Bool) -> String {
        var parts: [String] = []
        if channel.isMain, !channel.isArchived { parts.append(String(localized: "Main space")) }
        if selected { parts.append(String(localized: "Open")) }
        if channel.isUnread { parts.append(String(localized: "Unread")) }
        if channel.isArchived { parts.append(String(localized: "Archived")) }
        return parts.joined(separator: ", ")
    }

    @ViewBuilder private func menu(_ channel: T3ChannelSummary) -> some View {
        if channel.isUnread, !channel.isArchived {
            Button("Mark as read", systemImage: "checkmark.circle") { markRead(channel) }
        }
        let isMain = channel.isMain && !channel.isArchived
        if !channel.isArchived {
            if !isMain {
                Button(channel.isPinned ? "Unpin" : "Pin", systemImage: channel.isPinned ? "pin.slash" : "pin") { togglePin(channel) }
            }
            Button("Rename", systemImage: "pencil") { beginRename(channel) }
            if !isMain {
                Button("Change icon…", systemImage: "square.on.square") { searching = false; changingIcon = channel.id }
            }
        }
        if !isMain {
            Button(channel.isArchived ? "Unarchive" : "Archive",
                   systemImage: channel.isArchived ? "tray.and.arrow.up" : "archivebox") { toggleArchive(channel) }
        }
    }

    // MARK: Actions

    private func beginRename(_ channel: T3ChannelSummary) {
        renameText = channel.isUntitled ? "" : channel.displayTitle
        renaming = channel
    }

    private func commitRename() {
        guard let channel = renaming else { return }
        renaming = nil
        let title = renameText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty, title != channel.displayTitle else { return }
        change(channel) { try await store.renameT3Channel(threadID: channel.id, title: title) }
    }

    private func togglePin(_ channel: T3ChannelSummary) {
        change(channel) { try await store.applyPinDrop(channel.isPinned ? .unpin : .pin(before: nil), to: channel.id) }
    }

    private func apply(_ drop: T3PinDrop, to id: String) {
        guard let channel = store.t3Channels.first(where: { $0.id == id }) else { return }
        BottoHaptics.shared.play(.selection)
        change(channel) { try await store.applyPinDrop(drop, to: id) }
    }

    // MARK: Drop

    /// Where a dragged Space lands at a point in the sidebar's list: a gap in Pinned, or Spaces to unpin.
    private func dropTarget(_ point: CGPoint) -> T3SpaceDrag.Target? {
        guard let id = drag.id, let dragged = store.t3Channels.first(where: { $0.id == id }),
              !dragged.isMain, !dragged.isArchived else { return nil }
        let shelf = T3ChatShelf.spaces(store.t3Channels)
        let others = shelf.pinned.map(\.id).filter { $0 != id }
        let pinned = ((shelf.main.map { [$0.id] } ?? []) + shelf.pinned.map(\.id)).compactMap { dropFrames.frame($0) }
        if let bottom = pinned.map(\.maxY).max(), point.y <= bottom + 12 {
            return .init(place: .pinned, slot: T3PinDrop.slot(at: point.y, among: others.map { dropFrames.frame($0) }))
        }
        // Spaces ends with Create a space. With it out of view, an open Archived group may be what shows instead.
        if let end = dropFrames.frame(T3SpaceDropFrames.spacesEnd) {
            if point.y > end.maxY + 4 { return nil }
        } else if showsArchived, !shelf.spaces.contains(where: { dropFrames.frame($0.id).map { point.y <= $0.maxY + 4 } ?? false }) {
            return nil
        }
        return dragged.isPinned ? .init(place: .spaces) : nil
    }

    private func drop(_ id: String, _ target: T3SpaceDrag.Target) {
        let pins = T3ChatShelf.spaces(store.t3Channels).pinned.map(\.id)
        let drop = target.place == .spaces ? .unpin : T3PinDrop.place(id, at: target.slot, among: pins)
        if let drop { apply(drop, to: id) }
    }

    /// The line where a drop lands in Pinned, or Spaces lit up to take an unpin.
    @ViewBuilder private var dropMarks: some View {
        if let target = drag.target, let id = drag.id {
            let shelf = T3ChatShelf.spaces(store.t3Channels)
            let others = shelf.pinned.map(\.id).filter { $0 != id }.map { dropFrames.frame($0) }
            let lead = shelf.main.flatMap { dropFrames.frame($0.id) }
            // The line sits above the pin after the gap, or under the shown row before it.
            let after = others.indices.contains(target.slot) ? others[target.slot] : nil
            // Pins can change under a drag, so the saved gap may lie past the current ones.
            let previous = min(target.slot, others.count) - 1
            let before = previous >= 0 ? others[previous] : lead
            let last = others.last { $0 != nil } ?? lead
            switch target.place {
            case .pinned:
                if let y = after.map({ $0.minY - 1 }) ?? before.map({ $0.maxY + 1 }) {
                    T3DropLine().padding(.horizontal, 20).offset(y: y - 1.5)
                }
            case .spaces:
                let top = (last?.maxY ?? 0) + 8
                GeometryReader { geometry in
                    let bottom = (dropFrames.frame(T3SpaceDropFrames.spacesEnd)?.maxY ?? geometry.size.height - 8)
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .fill(BottoTheme.selection.opacity(0.5))
                        .strokeBorder(BottoTheme.action.opacity(0.6), lineWidth: 1.5)
                        .padding(.horizontal, 8)
                        .frame(height: max(0, bottom - top))
                        .offset(y: top)
                }
                .allowsHitTesting(false).accessibilityHidden(true)
            default:
                EmptyView()
            }
        }
    }

    private func toggleArchive(_ channel: T3ChannelSummary) {
        change(channel) { try await store.archiveT3Channel(threadID: channel.id, archived: !channel.isArchived) }
    }

    private func markRead(_ channel: T3ChannelSummary) {
        change(channel) { try await store.markT3ChannelVisited(threadID: channel.id) }
    }

    private func change(_ channel: T3ChannelSummary, action: @escaping @MainActor () async throws -> Void) {
        guard isExposed, !changing.contains(channel.id) else { return }
        guard store.isConnected else { connectionRequested = true; return }
        let scope = store.configuration?.id
        changing.insert(channel.id)
        error = nil
        Task {
            do { try await action() }
            catch where store.configuration?.id == scope { self.error = error.localizedDescription }
            catch { }
            if store.configuration?.id == scope { changing.remove(channel.id) }
        }
    }
}

/// A Space's long-press menu. On the iPad it lifts the Space as it opens, so a finger that moves on carries it
/// in any direction; a bare menu would take a downward move as a pick from its items.
private struct SpaceMenu<Items: View>: ViewModifier {
    let lifts: Bool
    let channel: T3ChannelSummary
    @ViewBuilder let items: () -> Items

    func body(content: Content) -> some View {
        if lifts {
            content.contextMenu { items() } preview: { T3SpaceDragPreview(channel: channel) }
        } else {
            content.contextMenu { items() }
        }
    }
}

/// On the iPad sidebar a Space lifts out of its row to be pinned, moved, or unpinned.
private struct SidebarDrag: ViewModifier {
    let enabled: Bool
    let channel: T3ChannelSummary
    let drag: T3SpaceDrag

    func body(content: Content) -> some View {
        if enabled {
            content.onDrag { drag.provider(for: channel.id, from: .sidebar) } preview: { T3SpaceDragPreview(channel: channel) }
        } else {
            content
        }
    }
}

private struct IconTarget: Identifiable {
    let id: String
}
