import XCTest

final class AvatarUITests: XCTestCase {
    @MainActor func testChangingALookFromTheBotPagePreservesTheDraft() {
        continueAfterFailure = false
        let app = launch()
        let composer = app.descendants(matching: .any)["chat-composer"]
        XCTAssertTrue(composer.waitForExistence(timeout: 5))
        composer.tap()
        composer.typeText("A draft for later")

        openLook(in: app)
        XCTAssertTrue(app.buttons["avatar-shape-bot"].isSelected)
        chooseShape("flame", in: app)
        app.navigationBars.buttons.firstMatch.tap()
        app.buttons["botto-page-done"].tap()
        XCTAssertTrue(composer.waitForExistence(timeout: 5))
        XCTAssertEqual(composer.value as? String, "A draft for later")
    }

    @MainActor func testEachPickSavesAndReopensSelected() {
        continueAfterFailure = false
        let app = launch()
        openLook(in: app)
        chooseShape("flame", in: app)
        let glass = app.buttons["avatar-texture-glass"]
        for _ in 0..<6 where !glass.isHittable { app.swipeUp() }
        glass.tap()
        XCTAssertTrue(glass.isSelected)
        app.navigationBars.buttons.firstMatch.tap()
        let look = app.buttons["botto-page-change-look"]
        XCTAssertTrue(look.waitForExistence(timeout: 6))
        look.tap()
        XCTAssertTrue(app.buttons["avatar-shape-flame"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["avatar-shape-flame"].isSelected)
        XCTAssertTrue(summary(in: app).label.hasPrefix("Flame ·"))
        XCTAssertTrue(summary(in: app).label.hasSuffix("· Glass"))
    }

    @MainActor func testSurpriseMeSavesANewLookKeepsWhatIsLockedAndOffersTheEarlierOne() {
        continueAfterFailure = false
        let app = launch()
        openLook(in: app)
        let before = summary(in: app).label
        app.buttons["avatar-surprise"].tap()
        let rolled = summary(in: app)
        XCTAssertTrue(rolled.waitForExistence(timeout: 2))
        XCTAssertNotEqual(rolled.label, before)
        XCTAssertFalse(rolled.label.hasPrefix("Bot ·"), "Surprise me never repeats the shape")

        let shape = rolled.label.components(separatedBy: " · ")[0]
        app.descendants(matching: .any)["avatar-keep-shape"].firstMatch.tap()
        app.buttons["avatar-surprise"].tap()
        XCTAssertTrue(summary(in: app).label.hasPrefix(shape + " ·"), "Keep shape holds the shape")

        let earlier = app.descendants(matching: .any)["avatar-rolls"].buttons.matching(
            NSPredicate(format: "label == %@", "Earlier roll: " + before)).firstMatch
        XCTAssertTrue(earlier.waitForExistence(timeout: 2))
        earlier.tap()
        XCTAssertEqual(summary(in: app).label, before)

        app.navigationBars.buttons.firstMatch.tap()
        app.buttons["botto-page-change-look"].tap()
        XCTAssertTrue(app.buttons["avatar-surprise"].waitForExistence(timeout: 5))
        XCTAssertEqual(summary(in: app).label, before, "Going back to an earlier roll saves it")
    }

    @MainActor func testLargestTextWithReducedMotionCanReachAvatarChoices() {
        continueAfterFailure = false
        let app = launch(["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL", "--reduce-motion"])
        openLook(in: app)
        XCTAssertTrue(app.buttons["avatar-surprise"].isHittable)
        chooseShape("flame", in: app)
        let neon = app.buttons["avatar-texture-neon"]
        for _ in 0..<12 where !neon.isHittable { app.swipeUp() }
        XCTAssertTrue(neon.isHittable && neon.isEnabled)
        neon.tap()
        XCTAssertTrue(neon.isSelected)
    }

    @MainActor func testDemoSampleCharacterCanBeColoredAndReplacedByAShape() {
        continueAfterFailure = false
        let app = launch()
        openLook(in: app)
        let sample = app.buttons["Try the sample character"]
        for _ in 0..<12 where !sample.isHittable { app.swipeUp() }
        sample.tap()
        let cat = app.staticTexts.containing(NSPredicate(format: "label BEGINSWITH %@", "Cat ·")).firstMatch
        for _ in 0..<12 where !cat.isHittable { app.swipeDown() }
        XCTAssertTrue(cat.waitForExistence(timeout: 5))
        let teal = app.buttons["avatar-color-teal"]
        for _ in 0..<8 where !teal.isHittable { app.swipeUp() }
        XCTAssertTrue(teal.isHittable && teal.isEnabled)
        teal.tap()
        XCTAssertTrue(teal.isSelected)

        let look = app.buttons["botto-page-change-look"]
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(look.waitForExistence(timeout: 5))
        look.tap()
        XCTAssertTrue(cat.waitForExistence(timeout: 5))
        for _ in 0..<8 where !teal.isHittable { app.swipeUp() }
        XCTAssertTrue(teal.isSelected)
        for _ in 0..<8 where !app.buttons["avatar-shape-egg"].isHittable { app.swipeDown() }
        chooseShape("egg", in: app)
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(look.waitForExistence(timeout: 5))
        look.tap()
        XCTAssertTrue(summary(in: app).waitForExistence(timeout: 5))
        XCTAssertTrue(summary(in: app).label.hasPrefix("Egg · Teal"))
        let egg = app.buttons["avatar-shape-egg"]
        for _ in 0..<6 where !egg.isHittable { app.swipeUp() }
        XCTAssertTrue(egg.isSelected)
    }

    @MainActor private func launch(_ arguments: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["--isolated-ui-test", "--demo"] + arguments
        app.launch()
        return app
    }

    @MainActor private func openLook(in app: XCUIApplication) {
        let header = app.buttons["t3-chat-header"]
        XCTAssertTrue(header.waitForExistence(timeout: 8))
        header.tap()
        let look = app.buttons["botto-page-change-look"]
        XCTAssertTrue(look.waitForExistence(timeout: 5))
        look.tap()
        XCTAssertTrue(app.buttons["avatar-surprise"].waitForExistence(timeout: 5))
    }

    @MainActor private func summary(in app: XCUIApplication) -> XCUIElement {
        app.staticTexts["avatar-summary"]
    }

    @MainActor private func chooseShape(_ shape: String, in app: XCUIApplication) {
        let choice = app.buttons["avatar-shape-" + shape]
        for _ in 0..<6 where !choice.isHittable { app.swipeUp() }
        XCTAssertTrue(choice.isHittable)
        choice.tap()
        XCTAssertTrue(choice.isSelected)
    }
}
