import Foundation
import Testing
@testable import Botto
@testable import BottoCore

@Suite struct T3SpaceTabSetTests {
    @Test func tabsHoldMainThenPinnedSpaces() {
        let tabs = T3SpaceTabSet([
            channel("main", "Main", isMain: true), channel("kitchen", "Kitchen renovation", pinned: true),
            channel("book", "Book club"), channel("old", "Old notes", pinned: true, archived: true)
        ])
        #expect(tabs.main?.id == "main")
        #expect(tabs.pins.map(\.id) == ["kitchen"])
        #expect(tabs.channel(for: .main)?.id == "main")
        #expect(tabs.channel(for: .space("kitchen"))?.id == "kitchen")
        #expect(tabs.channel(for: .space("book")) == nil)
    }

    @Test func aSpaceWithoutATabShowsUnderTheBotsTab() {
        let tabs = T3SpaceTabSet([channel("main", "Main", isMain: true), channel("kitchen", "Kitchen", pinned: true),
                                  channel("book", "Book club")])
        #expect(tabs.tab(showing: "kitchen") == .space("kitchen"))
        #expect(tabs.tab(showing: "book") == .main)
        #expect(tabs.tab(showing: "main") == .main)
        #expect(tabs.tab(showing: nil) == .main)
    }

    @Test func theBotsBadgeCountsSpacesThatHaveNoTab() {
        let tabs = T3SpaceTabSet([
            channel("main", "Main", isMain: true, waiting: true), channel("kitchen", "Kitchen", pinned: true, waiting: true),
            channel("book", "Book club", waiting: true), channel("garden", "Garden beds")
        ])
        // Main and Book club; Kitchen carries its own badge.
        #expect(tabs.mainBadge == 2)
    }

    @Test func labelsKeepTheFirstWordAndDropATrailingYear() {
        #expect(T3SpaceTabSet.labels(["Kitchen renovation", "Taxes 2026", "Japan", "2026"]) == ["Kitchen", "Taxes", "Japan", "2026"])
    }

    @Test func labelsThatWouldMatchKeepASecondWord() {
        #expect(T3SpaceTabSet.labels(["Weekend research", "weekend plan", "Writing desk"])
            == ["Weekend research", "weekend plan", "Writing"])
        #expect(T3SpaceTabSet.labels(["Taxes 2025", "Taxes 2026", "Garden"]) == ["Taxes 2025", "Taxes 2026", "Garden"])
    }

    private func channel(_ id: String, _ title: String, isMain: Bool = false, pinned: Bool = false,
                         archived: Bool = false, waiting: Bool = false) -> T3ChannelSummary {
        T3ChannelSummary(id: id, title: title, isMain: isMain, isPinned: pinned, isArchived: archived, isUnread: false,
                         status: waiting ? .waiting : .idle, preview: "", updatedAt: nil)
    }
}
