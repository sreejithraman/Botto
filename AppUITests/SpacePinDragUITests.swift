import XCTest

/// Pinning by drag on the iPad: into the rail or Pinned to pin, along them to reorder, out to unpin.
/// The demo pins Project update, Weekend research, Writing desk and Saturday plans, in that order.
final class SpacePinDragUITests: XCTestCase {
    @MainActor func testDraggingAPinUpTheRailMovesIt() throws {
        let app = try launch()
        drag(app.buttons["t3-rail-atlas"], to: app.buttons["t3-rail-canvas"], at: 0.15)
        assertOrder(["atlas", "canvas", "scout", "iris"], of: "t3-rail-", in: app)
        // The sidebar reads the same pin order.
        app.buttons["t3-rail-show-sidebar"].tap()
        XCTAssertTrue(app.buttons["t3-sidebar-hide"].waitForHittable())
        assertOrder(["atlas", "canvas", "scout", "iris"], of: "t3-space-", in: app)
    }

    @MainActor func testDraggingAPinOffTheRailUnpinsIt() throws {
        let app = try launch()
        drag(app.buttons["t3-rail-atlas"], to: app.buttons["t3-chat-header"], at: 0.5)
        assertGone(app.buttons["t3-rail-atlas"], "A pin let go over the conversation leaves the rail.")
        assertOrder(["canvas", "scout", "iris"], of: "t3-rail-", in: app)
    }

    @MainActor func testDraggingAHomeCardOntoTheRailPinsItThere() throws {
        let app = try launch()
        // Home's cards are the Spaces waiting on you, Saturday plans among them. Unpin it first.
        drag(app.buttons["t3-rail-atlas"], to: app.buttons["t3-chat-header"], at: 0.5)
        assertGone(app.buttons["t3-rail-atlas"], "Saturday plans comes off the rail.")
        app.buttons["t3-rail-show-sidebar"].tap()
        XCTAssertTrue(app.buttons["t3-sidebar-home"].waitForHittable())
        app.buttons["t3-sidebar-home"].tap()
        if app.buttons["t3-sidebar-hide"].isHittable { closeSidebar(app) }
        let card = app.buttons["t3-away-atlas"]
        XCTAssertTrue(card.waitForExistence(timeout: 5))
        drag(card, to: app.buttons["t3-rail-scout"], at: 0.2)
        assertOrder(["canvas", "atlas", "scout", "iris"], of: "t3-rail-", in: app)
        attach(app, "Rail: Saturday plans pinned from Home")
    }

    @MainActor func testDraggingAPinInTheSidebarReordersPinned() throws {
        let app = try openSidebar()
        drag(app.buttons["t3-space-atlas"], to: app.buttons["t3-space-scout"], at: 0.2)
        assertOrder(["canvas", "atlas", "scout", "iris"], of: "t3-space-", in: app)
        closeSidebar(app)
        assertOrder(["canvas", "atlas", "scout", "iris"], of: "t3-rail-", in: app)
    }

    @MainActor func testDraggingASpaceIntoPinnedPinsItThere() throws {
        let app = try openSidebar()
        drag(app.buttons["t3-space-demo-milo-research"], to: app.buttons["t3-space-scout"], at: 0.2)
        assertOrder(["canvas", "demo-milo-research", "scout", "iris", "atlas"], of: "t3-space-", in: app)
        attach(app, "Sidebar: Research notes dropped into Pinned")
        closeSidebar(app)
        assertOrder(["canvas", "demo-milo-research", "scout", "iris", "atlas"], of: "t3-rail-", in: app)
    }

    @MainActor func testDraggingAPinIntoSpacesUnpinsIt() throws {
        let app = try openSidebar()
        drag(app.buttons["t3-space-iris"], to: app.buttons["t3-space-demo-milo-weekend"], at: 0.5)
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated {
                app.buttons["t3-space-iris"].frame.minY > app.buttons["t3-space-atlas"].frame.maxY
            }
        }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [gone], timeout: 5), .completed, "Writing desk moves down into Spaces.")
        closeSidebar(app)
        assertGone(app.buttons["t3-rail-iris"], "An unpinned Space leaves the rail.")
    }

    // MARK: Helpers

    @MainActor private func launch() throws -> XCUIApplication {
        continueAfterFailure = false
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "The rail is the iPad's.")
        XCUIDevice.shared.orientation = .portrait
        let app = XCUIApplication()
        app.launchArguments = ["--demo", "--space-tabs-demo"]
        app.launch()
        XCTAssertTrue(app.buttons["t3-rail-atlas"].waitForExistence(timeout: readinessTimeout))
        XCTAssertTrue(app.buttons["t3-chat-header"].waitForExistence(timeout: readinessTimeout))
        return app
    }

    @MainActor private func openSidebar() throws -> XCUIApplication {
        let app = try launch()
        app.buttons["t3-rail-show-sidebar"].tap()
        XCTAssertTrue(app.buttons["t3-sidebar-hide"].waitForHittable())
        return app
    }

    @MainActor private func closeSidebar(_ app: XCUIApplication) {
        app.buttons["t3-sidebar-hide"].tap()
        XCTAssertTrue(app.buttons["t3-rail-main"].waitForHittable())
    }

    /// Holds the Space until it lifts, carries it slowly so each place it crosses can answer, then lets go.
    /// A quick hold lifts it, as a person dragging does; a longer one opens its menu first.
    @MainActor private func drag(_ element: XCUIElement, to target: XCUIElement, at height: CGFloat) {
        XCTAssertTrue(element.waitForHittable(), "\(element) can be lifted.")
        let start = element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        let end = target.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: height))
        start.press(forDuration: 0.6, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.6)
    }

    /// Waits until the Spaces with these ids stand top to bottom in this order.
    @MainActor private func assertOrder(_ ids: [String], of prefix: String, in app: XCUIApplication,
                                        file: StaticString = #filePath, line: UInt = #line) {
        let elements = ids.map { app.buttons[prefix + $0] }
        let ordered = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated {
                elements.allSatisfy(\.exists) && zip(elements, elements.dropFirst()).allSatisfy { $0.frame.midY < $1.frame.midY }
            }
        }, object: nil)
        let seen = ids.sorted { app.buttons[prefix + $0].frame.midY < app.buttons[prefix + $1].frame.midY }
        XCTAssertEqual(XCTWaiter.wait(for: [ordered], timeout: 5), .completed,
                       "Expected \(ids), saw \(seen)", file: file, line: line)
    }

    @MainActor private func assertGone(_ element: XCUIElement, _ message: String,
                                       file: StaticString = #filePath, line: UInt = #line) {
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
        XCTAssertEqual(XCTWaiter.wait(for: [gone], timeout: 5), .completed, message, file: file, line: line)
    }

    @MainActor private func attach(_ app: XCUIApplication, _ name: String) {
        let capture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        capture.name = name; capture.lifetime = .keepAlways; add(capture)
    }
}

private extension XCUIElement {
    @MainActor func waitForHittable(timeout: TimeInterval = 5) -> Bool {
        let hittable = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hittable == true"), object: self)
        return XCTWaiter.wait(for: [hittable], timeout: timeout) == .completed
    }
}
