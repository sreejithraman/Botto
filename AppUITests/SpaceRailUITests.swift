import XCTest

/// The iPad's floating rail: the bot's face and pinned spaces, widening into the sidebar.
final class SpaceRailUITests: XCTestCase {
    @MainActor func testTheRailWidensIntoTheSidebarAndBack() throws {
        let app = try launch(.portrait)
        XCTAssertFalse(app.tabBars.firstMatch.exists, "An iPad at full width shows the rail, not tabs.")
        let rail = app.buttons["t3-rail-show-sidebar"]
        XCTAssertTrue(rail.isHittable)
        XCTAssertTrue(app.buttons["t3-rail-main"].isHittable)
        XCTAssertGreaterThanOrEqual(app.buttons["t3-rail-main"].frame.width, 44, "Rail targets are at least 44 pt.")
        attach(app, "Rail: closed")

        rail.tap()
        let hide = app.buttons["t3-sidebar-hide"]
        XCTAssertTrue(hide.waitForHittable())
        XCTAssertTrue(app.buttons["t3-sidebar-home"].isHittable)
        XCTAssertTrue(app.buttons["t3-drawer-create-space"].exists)
        XCTAssertFalse(app.buttons["t3-rail-main"].isHittable, "The rail gives way to the sidebar.")
        attach(app, "Rail: the sidebar open over the content")

        hide.tap()
        XCTAssertTrue(app.buttons["t3-rail-main"].waitForHittable())
        XCTAssertFalse(hide.isHittable)
    }

    @MainActor func testTappingARailPinOpensItsSpace() throws {
        let app = try launch(.portrait)
        app.buttons.matching(identifier: "t3-rail-main").firstMatch.tap()
        let saturday = app.buttons["Saturday plans"].firstMatch
        XCTAssertTrue(saturday.isHittable)
        saturday.tap()
        assertHeader("Saturday plans", app: app)
        XCTAssertTrue(app.buttons["t3-rail-show-sidebar"].isHittable, "Opening from the rail keeps the rail.")
    }

    @MainActor func testInPortraitTheSidebarFloatsOverTheContent() throws {
        let app = try launch(.portrait)
        guard app.windows.firstMatch.frame.width < 1000 else {
            throw XCTSkip("This iPad is 1000 pt or wider in portrait, so its sidebar pushes the content.")
        }
        let header = app.buttons["t3-chat-header"]
        let before = header.frame
        app.buttons["t3-rail-show-sidebar"].tap()
        XCTAssertTrue(app.buttons["t3-sidebar-hide"].waitForHittable())
        XCTAssertEqual(header.frame.minX, before.minX, accuracy: 1, "The content stays put under the sidebar.")
        XCTAssertFalse(header.isHittable, "The scrim covers the content.")

        // Opening a space closes the sidebar over it.
        app.buttons["Weekend research"].firstMatch.tap()
        assertHeader("Weekend research", app: app)
        XCTAssertTrue(app.buttons["t3-rail-main"].waitForHittable())
    }

    @MainActor func testInLandscapeTheSidebarPushesTheContent() throws {
        let app = try launch(.landscapeLeft)
        guard app.windows.firstMatch.frame.width >= 1000 else {
            throw XCTSkip("This iPad is narrower than 1000 pt in landscape, so its sidebar floats.")
        }
        let header = app.buttons["t3-chat-header"]
        let before = header.frame
        app.buttons["t3-rail-show-sidebar"].tap()
        let hide = app.buttons["t3-sidebar-hide"]
        XCTAssertTrue(hide.waitForHittable())
        // Frames turn with the device, so compare them with each other rather than along one axis.
        let sidebar = app.descendants(matching: .any)["t3-spaces-drawer"].frame
        XCTAssertNotEqual(header.frame, before, "The sidebar pushes the content aside.")
        XCTAssertFalse(header.frame.intersects(sidebar), "Pushed content sits beside the sidebar.")
        XCTAssertTrue(header.isHittable, "Pushed content stays usable.")
        attach(app, "Rail: the sidebar beside the content")

        // Opening a space keeps a pushed sidebar open.
        app.buttons["Weekend research"].firstMatch.tap()
        assertHeader("Weekend research", app: app)
        XCTAssertTrue(hide.isHittable)
    }

    @MainActor func testASwipeFromTheLeftEdgeOpensTheSidebar() throws {
        let app = try launch(.portrait)
        let window = app.windows.firstMatch
        let start = window.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.25)).withOffset(CGVector(dx: 4, dy: 0))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 220, dy: 0)))
        XCTAssertTrue(app.buttons["t3-sidebar-hide"].waitForHittable())
    }

    @MainActor func testControlCommandSTogglesTheSidebar() throws {
        let app = try launch(.portrait)
        XCTAssertTrue(app.buttons["t3-rail-main"].waitForHittable())
        // The simulator can drop the first hardware key right after launch, before the window takes key focus.
        let hide = app.buttons["t3-sidebar-hide"]
        for _ in 0..<3 where !hide.isHittable {
            app.typeKey("s", modifierFlags: [.control, .command])
            _ = hide.waitForHittable(timeout: 2)
        }
        XCTAssertTrue(hide.isHittable)
        app.typeKey("s", modifierFlags: [.control, .command])
        XCTAssertTrue(app.buttons["t3-rail-main"].waitForHittable())
    }

    @MainActor func testLongPressingARailPinOffersUnpin() throws {
        let app = try launch(.portrait)
        let pin = app.buttons["Saturday plans"].firstMatch
        XCTAssertTrue(pin.isHittable)
        pin.press(forDuration: 1.0)
        let unpin = app.buttons["Unpin"]
        XCTAssertTrue(unpin.waitForExistence(timeout: 5))
        attach(app, "Rail: a pin's menu")
        unpin.tap()
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: pin)
        XCTAssertEqual(XCTWaiter.wait(for: [gone], timeout: 5), .completed, "Unpinning takes the space off the rail.")
    }

    // MARK: Helpers

    @MainActor private func launch(_ orientation: UIDeviceOrientation) throws -> XCUIApplication {
        continueAfterFailure = false
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "The rail is the iPad's.")
        XCUIDevice.shared.orientation = orientation
        let app = XCUIApplication()
        app.launchArguments = ["--demo", "--space-tabs-demo"]
        app.launch()
        XCTAssertTrue(app.buttons["t3-rail-show-sidebar"].waitForExistence(timeout: readinessTimeout))
        XCTAssertTrue(app.buttons["t3-chat-header"].waitForExistence(timeout: readinessTimeout))
        addTeardownBlock { @MainActor in XCUIDevice.shared.orientation = .portrait }
        return app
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
        // The whole screen, as the device holds it; an app capture crops a turned app to its portrait frame.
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
