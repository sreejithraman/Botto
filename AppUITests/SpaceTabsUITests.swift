import XCTest

/// The iPhone's tab bar: the bot first, then pinned spaces. Tapping a tab opens that space in place.
final class SpaceTabsUITests: XCTestCase {
    override func setUpWithError() throws {
        // A full-width iPad has the rail instead; SpaceRailUITests covers it.
        let pad = MainActor.assumeIsolated { UIDevice.current.userInterfaceIdiom == .pad }
        try XCTSkipIf(pad, "Tabs are the iPhone's.")
    }

    @MainActor func testTabsOpenPinnedSpacesInPlaceAndTheBotTabReturnsToMain() {
        let app = launch(["--space-tabs-demo"])
        let bar = app.tabBars.firstMatch
        let labels = tabLabels(bar)
        XCTAssertEqual(labels, ["Milo", "Project", "Weekend", "Writing", "Saturday"],
                       "The bot's own tab comes first, then pinned spaces in pin order.")

        bar.buttons["Weekend"].tap()
        assertHeader("Weekend research", app: app)
        XCTAssertTrue(bar.buttons["Weekend"].isSelected)
        XCTAssertTrue(app.textViews["chat-composer"].exists)
        XCTAssertLessThan(app.textViews["chat-composer"].frame.maxY, bar.frame.minY,
                          "The message pill floats above the tab bar.")

        bar.buttons["Saturday"].tap()
        assertHeader("Saturday plans", app: app)

        bar.buttons["Milo"].tap()
        assertHeader("Main Space", app: app)
        XCTAssertTrue(bar.buttons["Milo"].isSelected)
        attach(app, "Tabs: the bot's tab after a round trip")
    }

    @MainActor func testNeedsYouShowsAsTheSystemBadge() {
        let app = launch(["--space-tabs-demo"])
        let bar = app.tabBars.firstMatch
        // The main space and Saturday plans each hold a question.
        XCTAssertFalse((bar.buttons["Milo"].value as? String ?? "").isEmpty)
        XCTAssertFalse((bar.buttons["Saturday"].value as? String ?? "").isEmpty)
        XCTAssertTrue((bar.buttons["Weekend"].value as? String ?? "").isEmpty)
    }

    @MainActor func testAnUnpinnedSpaceSitsUnderTheBotTab() {
        let app = launch(["--space-tabs-demo"])
        let bar = app.tabBars.firstMatch
        bar.buttons["Weekend"].tap()
        assertHeader("Weekend research", app: app)

        WorkspaceNavigation.openSpace("demo-milo-research", in: app)
        assertHeader("Research notes", app: app)
        XCTAssertTrue(bar.buttons["Milo"].waitForSelection())
        XCTAssertFalse(bar.buttons["Weekend"].isSelected)

        // Tapping the bot's tab again goes back to the main space.
        bar.buttons["Milo"].tap()
        assertHeader("Main Space", app: app)
    }

    @MainActor func testTheEdgePanelOpensOverATab() {
        let app = launch(["--space-tabs-demo"])
        app.tabBars.firstMatch.buttons["Writing"].tap()
        assertHeader("Writing desk", app: app)
        // A swipe in from the leading edge, past the tab bar's own gestures.
        let window = app.windows.firstMatch
        let edge = window.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.45)).withOffset(CGVector(dx: 2, dy: 0))
        edge.press(forDuration: 0.05, thenDragTo: edge.withOffset(CGVector(dx: 260, dy: 0)))
        XCTAssertTrue(app.textFields["t3-drawer-search"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.descendants(matching: .any)["t3-spaces-drawer"].isHittable)
        attach(app, "Tabs: the panel over a tab")
    }

    @MainActor func testDraggingAPinInThePanelReordersTheTabs() {
        let app = launch(["--space-tabs-demo"])
        let window = app.windows.firstMatch
        let edge = window.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.45)).withOffset(CGVector(dx: 2, dy: 0))
        edge.press(forDuration: 0.05, thenDragTo: edge.withOffset(CGVector(dx: 260, dy: 0)))
        let saturday = app.buttons["t3-space-atlas"], project = app.buttons["t3-space-canvas"]
        XCTAssertTrue(saturday.waitForExistence(timeout: 5) && project.exists)
        // Hold Saturday plans until it lifts, then carry it above Project update.
        saturday.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            .press(forDuration: 1.2, thenDragTo: project.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.1)),
                   withVelocity: .slow, thenHoldForDuration: 0.6)
        let moved = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated { saturday.frame.midY < project.frame.midY }
        }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [moved], timeout: 5), .completed, "Saturday plans now leads Pinned.")
        attach(app, "Panel: Saturday plans dragged to the top of Pinned")
        // Close the panel over the dimmed space; the tab bar follows the shared pin order.
        window.coordinate(withNormalizedOffset: CGVector(dx: 0.96, dy: 0.5)).tap()
        let bar = app.tabBars.firstMatch
        XCTAssertTrue(bar.buttons["Milo"].waitForExistence(timeout: 5))
        let reordered = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated { bar.buttons.allElementsBoundByIndex.map(\.label) == ["Milo", "Saturday", "Project", "Weekend", "Writing"] }
        }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [reordered], timeout: 5), .completed, "Saw \(tabLabels(bar))")
    }

    @MainActor func testASixthTabMovesToMore() {
        let app = launch(["--space-tabs-overflow"])
        let bar = app.tabBars.firstMatch
        let labels = tabLabels(bar)
        // "Weekend research" keeps its second word beside "Weekend plan", which waits in More.
        XCTAssertEqual(labels, ["Milo", "Project", "Weekend research", "Writing", "More"])
        bar.buttons["More"].tap()
        // Six pins: three fit beside the bot and More, three wait in More.
        let rows = app.tables.cells
        XCTAssertTrue(rows.firstMatch.waitForExistence(timeout: 5))
        XCTAssertEqual(rows.count, 3)
        attach(app, "Tabs: More")
        let row = rows.firstMatch
        // The row's name, not its needs-you count.
        let name = row.staticTexts.allElementsBoundByIndex.map(\.label).first { Int($0) == nil } ?? ""
        XCTAssertEqual(name, "Saturday", "More holds the later pins, in pin order.")
        row.tap()
        assertHeader(name, app: app)

        // More keeps its place, as iOS does: away and back returns to the same space.
        bar.buttons["Milo"].tap()
        assertHeader("Main Space", app: app)
        bar.buttons["More"].tap()
        assertHeader(name, app: app)
        bar.buttons["Milo"].tap()
        assertHeader("Main Space", app: app)
    }

    // MARK: Helpers

    @MainActor private func launch(_ arguments: [String]) -> XCUIApplication {
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait
        let app = XCUIApplication()
        app.launchArguments = ["--demo"] + arguments
        app.launch()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: readinessTimeout))
        XCTAssertTrue(app.buttons["t3-chat-header"].waitForExistence(timeout: readinessTimeout))
        return app
    }

    @MainActor private func tabLabels(_ bar: XCUIElement) -> [String] {
        bar.buttons.allElementsBoundByIndex.map(\.label)
    }

    @MainActor private func assertHeader(_ title: String, app: XCUIApplication,
                                         file: StaticString = #filePath, line: UInt = #line) {
        let header = app.buttons["t3-chat-header"]
        let shown = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated { header.exists && header.label.hasPrefix(title) }
        }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [shown], timeout: 8), .completed,
                       "Expected \(title), saw \(header.label)", file: file, line: line)
    }

    @MainActor private func attach(_ app: XCUIApplication, _ name: String) {
        let capture = XCTAttachment(screenshot: app.screenshot())
        capture.name = name; capture.lifetime = .keepAlways; add(capture)
    }
}

private extension XCUIElement {
    @MainActor func waitForSelection(timeout: TimeInterval = 5) -> Bool {
        let selected = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isSelected == true"), object: self)
        return XCTWaiter.wait(for: [selected], timeout: timeout) == .completed
    }
}
