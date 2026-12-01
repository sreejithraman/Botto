import SwiftUI
import UIKit
import BottoCore

/// One tab in the iPhone's bar: the bot's own tab first, then each pinned space.
/// The bot's tab also holds whatever isn't pinned: other spaces opened from the panel, and the new-space page.
enum T3SpaceTab: Hashable {
    case main
    case space(String)
}

/// The tabs as iOS lays them out: the bot's face, then pinned spaces in pin order. iOS turns a sixth into More.
struct T3SpaceTabSet: Equatable {
    struct Pin: Equatable, Identifiable {
        let channel: T3ChannelSummary
        /// The short name under the tab.
        let label: String
        var id: String { channel.id }
    }

    let main: T3ChannelSummary?
    let pins: [Pin]
    /// Spaces that need you but have no tab of their own, so the bot's tab counts them.
    let untabbedNeedingYou: Int

    init(_ channels: [T3ChannelSummary]) {
        let shelf = T3ChatShelf.spaces(channels)
        main = shelf.main
        let labels = Self.labels(shelf.pinned.map(\.displayTitle))
        pins = zip(shelf.pinned, labels).map(Pin.init)
        untabbedNeedingYou = shelf.spaces.count(where: \.needsYou)
    }

    var mainBadge: Int { (main?.needsYou == true ? 1 : 0) + untabbedNeedingYou }

    func tab(showing channelID: String?) -> T3SpaceTab {
        guard let channelID, pins.contains(where: { $0.id == channelID }) else { return .main }
        return .space(channelID)
    }

    func channel(for tab: T3SpaceTab) -> T3ChannelSummary? {
        switch tab {
        case .main: main
        case .space(let id): pins.first { $0.id == id }?.channel
        }
    }

    /// Short names under the tabs: the first word, without a trailing year ("Taxes 2026" reads "Taxes").
    /// Spaces whose short names would match keep more words, so "Weekend research" and "Weekend plan",
    /// or "Taxes 2025" and "Taxes 2026", stay apart.
    static func labels(_ titles: [String]) -> [String] {
        let words = titles.map { $0.split(whereSeparator: \.isWhitespace).map(String.init) }
        func short(_ words: [String], keep count: Int) -> String {
            var kept = words
            if count == 1, kept.count > 1, let last = kept.last, last.count == 4, last.allSatisfy(\.isNumber) { kept.removeLast() }
            return kept.prefix(count).joined(separator: " ")
        }
        var labels = zip(titles, words).map { title, words in words.isEmpty ? title : short(words, keep: 1) }
        // Lengthen only the names that collide, one word at a time, until each is unique or whole.
        for count in 2...max(2, words.map(\.count).max() ?? 2) {
            let clashing = Set(labels.indices.filter { index in
                labels.indices.contains { $0 != index && labels[$0].localizedCaseInsensitiveCompare(labels[index]) == .orderedSame }
            })
            guard !clashing.isEmpty else { break }
            for index in clashing where !words[index].isEmpty { labels[index] = short(words[index], keep: count) }
        }
        return labels
    }
}

/// Tab bar images. The bot's tab is a still face in its own colours; spaces are template images iOS tints.
/// The tab bar redraws on every space update, so each image renders once per look and keeps.
@MainActor final class T3SpaceTabImages {
    static let pointSize: CGFloat = 28

    private var face: (profile: BotProfile, scale: CGFloat, image: Image)?
    private var spaces: [SpaceKey: Image] = [:]

    private struct SpaceKey: Hashable {
        let id: String
        let title: String
        let svg: String?
        let color: String?
        let selected: Bool
        let scale: CGFloat
    }

    /// A custom look may still be preparing on a cold launch. Until it's ready the tab shows a plain mark,
    /// and the render cache's update redraws the bar with the face.
    func face(_ profile: BotProfile, scale: CGFloat) -> Image {
        if let face, face.profile == profile, face.scale == scale { return face.image }
        let geometry = (profile.look ?? .fallback).displayDefinition, depth = BotAvatarTexture(profile.look).depth
        guard BotAvatarRenderCache.shared.asset(for: geometry, depth: depth) != nil else {
            Task { _ = try? await BotAvatarRenderCache.shared.prepare(geometry, depth: depth) }
            return Image(systemName: "circle.fill")
        }
        let renderer = ImageRenderer(content: BotAvatarMark(profile: profile, size: Self.pointSize)
            .frame(width: Self.pointSize, height: Self.pointSize))
        renderer.scale = scale
        let image = renderer.uiImage.map { Image(uiImage: $0.withRenderingMode(.alwaysOriginal)) }
            ?? Image(systemName: "circle.fill")
        face = (profile, scale, image)
        return image
    }

    /// The space's icon as a template, filled when selected; its first letter until it has one.
    func space(_ channel: T3ChannelSummary, selected: Bool, scale: CGFloat) -> Image {
        let key = SpaceKey(id: channel.id, title: channel.displayTitle, svg: channel.icon?.svg, color: channel.icon?.color,
                           selected: selected, scale: scale)
        if let image = spaces[key] { return image }
        if spaces.count > 64 { spaces.removeAll() }
        let image = Image(uiImage: SpaceIconTemplate.image(for: SpaceIconPresentation(channel), selected: selected,
                                                           pointSize: Self.pointSize - 3, scale: scale))
        spaces[key] = image
        return image
    }
}

/// The iPhone's shell: a native tab bar of the bot and pinned spaces over one shared conversation surface.
/// Tapping a tab opens that space in place. Only the selected tab mounts the surface; the others stay empty.
struct T3SpaceTabView<Surface: View>: View {
    let store: AppStore
    let tabs: T3SpaceTabSet
    @Binding var selection: T3SpaceTab
    /// The space a tab tap is opening, covered until it opens.
    let opening: T3ChannelSummary?
    let onSelect: (T3SpaceTab) -> Void
    @ViewBuilder let surface: () -> Surface

    @Environment(\.displayScale) private var displayScale
    @State private var images = T3SpaceTabImages()

    var body: some View {
        TabView(selection: tabBinding) {
            Tab(value: T3SpaceTab.main) {
                page(.main)
            } label: {
                Label {
                    Text(store.primaryT3Bot?.name.nonEmpty ?? String(localized: "Main"))
                } icon: {
                    images.face(store.primaryT3Bot ?? BotProfile(id: "t3-waking", name: ""), scale: displayScale)
                }
            }
            .badge(tabs.mainBadge)
            .accessibilityIdentifier("t3-tab-main")

            ForEach(tabs.pins) { pin in
                let tab = T3SpaceTab.space(pin.id)
                Tab(value: tab) {
                    page(tab)
                } label: {
                    Label {
                        Text(pin.label)
                    } icon: {
                        images.space(pin.channel, selected: selection == tab, scale: displayScale)
                    }
                }
                .badge(pin.channel.needsYou ? 1 : 0)
                .accessibilityIdentifier("t3-tab-\(pin.id)")
            }
        }
        .tint(BottoTheme.action)
    }

    /// A tap on the tab already shown still reaches `onSelect`, so the bot's tab can return to the main space.
    private var tabBinding: Binding<T3SpaceTab> {
        Binding(get: { selection }, set: { tab in
            selection = tab
            onSelect(tab)
        })
    }

    /// Only the selected tab mounts the surface. iOS doesn't report a pick from More to the selection,
    /// so a page that appears while another tab is selected claims it. The page keeps one identity,
    /// so a tab that gives up the surface while on screen doesn't appear again and reclaim it.
    private func page(_ tab: T3SpaceTab) -> some View {
        ZStack {
            BottoTheme.paper.ignoresSafeArea()
            if selection == tab {
                // Under the cover is still the previous space; nothing in it may be read or reached.
                let covered = opening.map { tabs.tab(showing: $0.id) == tab } ?? false
                surface()
                    .accessibilityHidden(covered)
                    .overlay {
                        if covered, let opening { T3SpaceOpeningCover(title: opening.displayTitle) }
                    }
            }
        }
        .onAppear { if selection != tab { tabBinding.wrappedValue = tab } }
    }
}

/// Stands over the previous space while a tab's space opens, so its messages never show under another name.
private struct T3SpaceOpeningCover: View {
    let title: String

    var body: some View {
        VStack(spacing: 12) {
            ProgressView()
            Text(title).font(.bottoRounded(.headline)).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(BottoTheme.paper.ignoresSafeArea())
        .accessibilityElement(children: .combine)
        .accessibilityLabel(Text("Opening \(title)"))
        .accessibilityIdentifier("t3-tab-opening")
    }
}

private extension String {
    var nonEmpty: String? { isEmpty ? nil : self }
}
