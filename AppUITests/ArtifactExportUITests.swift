import XCTest
import UIKit

final class ArtifactExportUITests: XCTestCase {
    @MainActor func testCompletedPreviewAndExportRemainUsableAcrossBackgroundRecovery() {
        let app = openArtifact("notes.txt")
        let expected = "All sample files stay on this device."
        let text = app.textViews.matching(NSPredicate(
            format: "label CONTAINS %@ OR value CONTAINS %@", expected, expected)).firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: 10))
        XCUIDevice.shared.press(.home)
        app.activate()
        assertOutputActions(in: app)
        XCTAssertTrue(text.exists)
        XCTAssertFalse(app.descendants(matching: .any)["artifact-error"].exists)
        tapOutput("artifact-share", label: "Share", in: app)
        XCTAssertTrue(shareCopy(in: app).waitForExistence(timeout: 5))
        ArtifactOutputActions.dismissShare(in: app)
        assertOutputActions(in: app)
        capture("Completed local file after background recovery", app: app)
    }

    @MainActor private func openArtifact(_ filename: String) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--demo"]
        app.launch()
        WorkspaceNavigation.openSpace("canvas", in: app)
        let transcript = app.descendants(matching: .any).matching(identifier: "chat-transcript").firstMatch
        XCTAssertTrue(transcript.waitForExistence(timeout: 5))
        let cards = app.buttons.matching(NSPredicate(format: "label == %@", "Open " + filename))
        // A card taller than the reading area counts once its centre, where it is tapped, is inside.
        let visibleCard = {
            let area = readingArea(of: transcript, in: app)
            return cards.allElementsBoundByIndex.first {
                let frame = $0.frame
                return $0.exists && $0.isEnabled && $0.isHittable && (area.contains(frame)
                    || frame.height > area.height && area.contains(CGPoint(x: frame.midX, y: frame.midY)))
            }
        }
        // A swipe's momentum can leave the card under the banner. Drag it to the
        // reading area's upper third, clear of the Latest messages button, and hold.
        for _ in 0..<8 {
            guard visibleCard() == nil else { break }
            guard let card = cards.allElementsBoundByIndex.first(where: \.exists) else { transcript.swipeDown(); continue }
            let area = readingArea(of: transcript, in: app), frame = card.frame
            guard area.height > 0 else { break }
            // Keep the whole card, with a little margin, inside a short area at large text sizes.
            let room = (area.height - frame.height) / 2, margin = min(8, max(room, 0))
            let target = room < 0 ? area.midY : min(max(area.minY + area.height / 3, area.minY + frame.height / 2 + margin),
                                                    area.maxY - frame.height / 2 - margin)
            let distance = min(max(target - frame.midY, -area.height / 2), area.height / 2)
            guard abs(distance) >= 1 else { break }
            let start = app.coordinate(withNormalizedOffset: .zero).withOffset(
                CGVector(dx: area.midX - app.frame.minX, dy: area.midY - distance / 2 - app.frame.minY))
            start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: distance)),
                        withVelocity: .slow, thenHoldForDuration: 0.3)
        }
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated { visibleCard() != nil }
        }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 5), .completed,
                       "The requested file card must be enabled and reachable after chat layout settles.")
        guard let card = visibleCard() else {
            XCTFail("The requested file card became unavailable before opening.")
            return app
        }
        card.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        assertOutputActions(in: app)
        XCTAssertFalse(app.descendants(matching: .any)["artifact-error"].exists)
        return app
    }

    /// A photo's Share sheet labels only the action's title, not its cell.
    @MainActor private func shareCopy(in app: XCUIApplication) -> XCUIElement {
        app.otherElements["ActivityListView"].staticTexts["Copy"].firstMatch
    }

    @MainActor private func outputAction(_ identifier: String, label: String, in app: XCUIApplication) -> XCUIElement {
        ArtifactOutputActions.action(identifier, label: label, in: app)
    }

    @MainActor private func openOutputMenu(in app: XCUIApplication) {
        ArtifactOutputActions.open(in: app)
    }

    @MainActor private func assertOutputActions(in app: XCUIApplication) {
        ArtifactOutputActions.assertAvailable(in: app)
    }

    @MainActor private func tapOutput(_ identifier: String, label: String, in app: XCUIApplication) {
        openOutputMenu(in: app)
        let action = outputAction(identifier, label: label, in: app)
        XCTAssertTrue(action.waitForExistence(timeout: 5) && action.isHittable && action.isEnabled)
        action.tap()
    }

    @MainActor private func capture(_ name: String, app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        let hierarchy = XCTAttachment(string: app.debugDescription)
        hierarchy.name = name + " hierarchy"
        hierarchy.lifetime = .keepAlways
        add(hierarchy)
    }

    @MainActor func testPDFPreviewZoomAndShareCancellation() {
        let app = openArtifact("report.pdf")
        let text = app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "Canvas demo")).firstMatch
        let displayed = text.waitForExistence(timeout: 15)
        capture("PDF loaded state", app: app)
        XCTAssertTrue(displayed, "Quick Look must display the actual PDF page, not merely accept its file type.")
        capture("PDF before zoom", app: app)
        let original = text.frame
        app.pinch(withScale: 2, velocity: 1)
        XCTAssertTrue(text.waitForExistence(timeout: 5))
        XCTAssertGreaterThan(text.frame.width, original.width * 1.25, "The native PDF page must actually zoom.")
        capture("PDF after zoom", app: app)
        tapOutput("artifact-share", label: "Share", in: app)
        XCTAssertTrue(shareCopy(in: app).waitForExistence(timeout: 5))
        capture("Native PDF Share", app: app)
        ArtifactOutputActions.dismissShare(in: app)
        assertOutputActions(in: app)
        XCTAssertTrue(text.exists)
        app.buttons["artifact-done"].tap()
        XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "chat-transcript").firstMatch.waitForExistence(timeout: 5))
    }

    @MainActor func testTextPreviewSaveCancellationAndConnectionReplacement() {
        let app = openArtifact("notes.txt")
        let text = app.textViews.containing(NSPredicate(
            format: "label CONTAINS %@ OR value CONTAINS %@",
            "All sample files stay on this device.", "All sample files stay on this device.")).firstMatch
        let displayed = text.waitForExistence(timeout: 15)
        capture("Native text preview", app: app)
        XCTAssertTrue(displayed, "The text reader must render the downloaded UTF-8 content.")

        tapOutput("artifact-save", label: "Save to Files", in: app)
        let picker = readyFilesPicker(in: app, captureName: "Native Save to Files")
        cancelFilesPicker(in: app, picker: picker)
        assertOutputActions(in: app)
        capture("Text preview after Save cancellation", app: app)
        XCTAssertTrue(text.exists)
        XCTAssertFalse(app.alerts["Export Failed"].exists)

        // Native cancellation must release this output session. Reopening must
        // present a usable exporter before the external route wins.
        tapOutput("artifact-save", label: "Save to Files", in: app)
        _ = readyFilesPicker(in: app, captureName: "Reopened Save before connection replacement")
        assertConnectionReplacement(in: app)
        XCTAssertFalse(filesPicker(in: app).exists, "Connection replacement must close the child exporter.")
        XCTAssertFalse(app.textFields["DOCPicker.filenameTextField"].exists)
    }

    @MainActor func testKeepingBothCopiesClosesFilesWithoutReopeningIt() throws {
        #if !targetEnvironment(simulator)
        throw XCTSkip("This test writes copies to the local Files provider.")
        #else
        // `chart.png` stays clear of the absence record that guards `notes.txt`.
        let app = openArtifact("chart.png")
        for attempt in 1...2 {
            tapOutput("artifact-save", label: "Save to Files", in: app)
            let picker = readyFilesPicker(in: app, captureName: "Files before Save \(attempt)")
            picker.buttons["Save"].tap()
            // Earlier runs can leave `chart.png`, so either Save may collide. The second must.
            let choices = keepBothChoices(in: app)
            let resolved = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
                MainActor.assumeIsolated { choices.contains(where: \.exists) || !picker.exists }
            }, object: nil)
            XCTAssertEqual(XCTWaiter.wait(for: [resolved], timeout: 20), .completed)
            if let keepBoth = choices.first(where: \.exists) { keepBoth.tap() }
            else { XCTAssertEqual(attempt, 1, "The second Save must collide.") }
            XCTAssertTrue(picker.waitForNonExistence(timeout: 20), "Save must dismiss Files.")
            let reopened = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
                MainActor.assumeIsolated { picker.exists }
            }, object: nil)
            let stayedClosed = XCTWaiter.wait(for: [reopened], timeout: 5) == .timedOut
            capture("Reader after Save \(attempt)", app: app)
            XCTAssertTrue(stayedClosed, "Files must not present itself again after Save.")
            assertOutputActions(in: app)
        }
        XCTAssertFalse(app.alerts["Export Failed"].exists)
        #endif
    }

    @MainActor func testSpaceAttachmentSaveToFilesAndReopenSavedOriginal() throws {
        #if !targetEnvironment(simulator)
        throw XCTSkip("The durable export fixture writes only to an owned CI simulator.")
        #else
        try requireExportPreflight()
        let stem = "notes"
        let identity = XCTAttachment(string: "notes.txt")
        identity.name = "Artifact export default filename"
        identity.lifetime = .keepAlways
        add(identity)

        let app = openArtifact("notes.txt")
        tapOutput("artifact-save", label: "Save to Files", in: app)
        let picker = readyFilesPicker(in: app, captureName: "Files picker before default-name Save")
        let save = picker.buttons["Save"]
        let canSave = save.waitForExistence(timeout: 5)
        capture("Files picker before actual Save", app: app)
        XCTAssertTrue(canSave && save.isEnabled)
        save.tap()
        let dismissed = picker.waitForNonExistence(timeout: 5)
        capture("Preview after actual Files Save", app: app)
        XCTAssertTrue(dismissed, "The native exporter must dismiss after Save.")
        XCTAssertFalse(app.textFields["DOCPicker.filenameTextField"].exists)
        XCTAssertFalse(app.alerts["Export Failed"].exists)
        let preview = app.descendants(matching: .any).matching(identifier: "artifact-preview").firstMatch
        let transcript = app.descendants(matching: .any).matching(identifier: "chat-transcript").firstMatch
        let close = app.buttons["artifact-done"]
        XCTAssertTrue(close.waitForExistence(timeout: 5) && close.isEnabled)
        close.tap()
        // The transcript's own `isHittable` is false even before the reader opens: its collection view
        // never hit-tests as itself. A file card the user can touch proves the transcript is back, uncovered.
        let cards = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Open "))
        let closed = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated {
                !preview.exists && transcript.exists && cards.allElementsBoundByIndex.contains(where: \.isHittable)
            }
        }, object: nil)
        let dismissedReader = XCTWaiter.wait(for: [closed], timeout: 5)
        capture("Closed preview after Files Save", app: app)
        XCTAssertEqual(dismissedReader, .completed, "Close must return to the Space transcript.")
        app.terminate()
        reopenSavedOriginalInFiles(stem: stem)
        // The runner proves absence before Save and reads these provider bytes afterward.
        #endif
    }

    @MainActor private func requireExportPreflight() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let actualDevice = UUID(uuidString: environment["SIMULATOR_UDID"] ?? ""),
              let encoded = environment["BOTTO_ARTIFACT_EXPORT_ABSENCE"],
              let record = try? JSONSerialization.jsonObject(with: Data(encoded.utf8)) as? [String: Any],
              record["record_kind"] as? String == "botto-artifact-export-absence-v1",
              record["status"] as? String == "absent", record["saved_filename"] as? String == "notes.txt",
              let expectedDevice = record["device_udid"] as? String,
              UUID(uuidString: expectedDevice) == actualDevice,
              let started = record["not_before"] as? Double,
              let checked = record["checked_unix_seconds"] as? Double,
              started.isFinite, checked.isFinite, started > 0, checked >= started,
              checked <= Date().timeIntervalSince1970 else {
            throw XCTSkip("Run through check.sh with verified absence for this exact owned Simulator.")
        }
    }

    /// Files hosts this alert out of process, where `app.buttons` doesn't reach it.
    @MainActor private func keepBothChoices(in app: XCUIApplication) -> [XCUIElement] {
        let label = NSPredicate(format: "label == %@", "Keep Both")
        return [app, XCUIApplication(bundleIdentifier: "com.apple.springboard")].map {
            $0.descendants(matching: .any).matching(label).firstMatch
        }
    }

    @MainActor private func filesPicker(in app: XCUIApplication) -> XCUIElement {
        app.otherElements.matching(NSPredicate(
            format: "identifier BEGINSWITH %@",
            "DOC.browsingRoot Source: com.apple.FileProvider.LocalStorage,"
        )).firstMatch
    }

    @MainActor private func readyFilesPicker(in app: XCUIApplication, captureName: String) -> XCUIElement {
        let picker = filesPicker(in: app)
        // Provider readiness does not require a system filename editor.
        let hasPicker = picker.waitForExistence(timeout: 10)
        let save = picker.buttons["Save"].firstMatch
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated { save.exists && save.isEnabled }
        }, object: nil)
        let hasSave = hasPicker && XCTWaiter.wait(for: [ready], timeout: 5) == .completed
        capture(captureName, app: app)
        XCTAssertTrue(hasPicker && hasSave, "Require the actual local Files root and usable Save.")
        return picker
    }

    @MainActor private func cancelFilesPicker(in app: XCUIApplication, picker: XCUIElement) {
        let cancel = app.buttons["Cancel"]
        if cancel.exists && cancel.isHittable {
            cancel.tap()
        } else {
            // CI's native sheet has no Cancel button. Start in its top margin,
            // above the navigation bar and scrollable file list, using live bounds.
            let frame = picker.frame
            capture("Files picker before sheet dismissal gesture", app: app)
            XCTAssertFalse(frame.isNull || frame.isInfinite || frame.isEmpty)
            XCTAssertGreaterThan(frame.height, 100)
            let start = picker.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.01))
            let end = picker.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.85))
            start.press(forDuration: 0.05, thenDragTo: end)
        }
        let dismissed = picker.waitForNonExistence(timeout: 5)
        capture("Artifact preview after native picker cancellation", app: app)
        XCTAssertTrue(dismissed, "Canceling the native picker must dismiss it.")
        XCTAssertFalse(app.textFields["DOCPicker.filenameTextField"].exists)
    }

    @MainActor private func reopenSavedOriginalInFiles(stem: String) {
        // Bundle identity confirmed from the installed Files.app Info.plist.
        // Open from the provider's durable directory rather than Recents search,
        // whose separate index may not include a file just saved by another app.
        let files = XCUIApplication(bundleIdentifier: "com.apple.DocumentsApp")
        files.activate()
        let foreground = files.wait(for: .runningForeground, timeout: 5)
        capture("Files app opened independently", app: files)
        XCTAssertTrue(foreground)
        let browse = files.tabBars.buttons["Browse"].firstMatch
        let oldPreview = files.buttons["QLOverlayDoneButtonAccessibilityIdentifier"].firstMatch
        // Files can resume the previous run's Quick Look document. Its Browse
        // tab still exists underneath, but cannot be tapped until preview closes.
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated {
                (browse.exists && browse.isHittable) || (oldPreview.exists && oldPreview.isHittable)
            }
        }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 10), .completed)
        capture("Files before Browse", app: files)
        if oldPreview.exists && oldPreview.isHittable {
            oldPreview.tap()
            XCTAssertTrue(oldPreview.waitForNonExistence(timeout: 5))
            capture("Files after closing its previous document", app: files)
        }
        let hasBrowse = browse.waitForExistence(timeout: 5)
        XCTAssertTrue(hasBrowse && browse.isHittable)
        // Retapping the selected Browse tab navigates from the provider directory
        // back to Locations. Keep an already visible directory in place.
        if !browse.isSelected { browse.tap() }
        let localLocation = files.cells["DOC.sidebar.item.On My iPhone"].firstMatch
        if localLocation.exists && localLocation.isHittable { localLocation.tap() }
        let localFiles = filesPicker(in: files)
        let hasLocalFiles = localFiles.waitForExistence(timeout: 5)
        capture("Files local provider before reopening saved original", app: files)
        XCTAssertTrue(hasLocalFiles)
        // Files presents documents as collection cells, with extension display
        // controlled by the system. Reject an ambiguous match before opening.
        let matches = localFiles.collectionViews.cells.containing(NSPredicate(
            format: "label IN %@", [stem, stem + ".txt"]))
        let savedFile = matches.firstMatch
        let visibleFile = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated { matches.count == 1 && savedFile.exists && savedFile.isHittable }
        }, object: nil)
        let found = XCTWaiter.wait(for: [visibleFile], timeout: 15)
        capture("Saved notes.txt in Files local provider", app: files)
        XCTAssertEqual(found, .completed, "Files must expose this run's exact saved output for opening.")
        savedFile.tap()
        let title = files.navigationBars.matching(NSPredicate(format: "identifier IN %@", [stem, stem + ".txt"])).firstMatch
        let expected = "Canvas demo\n\nDraft, review, then publish. All sample files stay on this device.\n"
        let text = files.textViews.matching(NSPredicate(format: "value == %@", expected)).firstMatch
        let loaded = text.waitForExistence(timeout: 15)
        capture("Saved original reopened through Files", app: files)
        XCTAssertTrue(loaded, "Files must render the entire exact text, including both newlines and the final newline.")
        XCTAssertEqual(text.value as? String, expected)
        XCTAssertTrue(title.exists, "The reopened preview must identify the original notes.txt filename.")
    }

    @MainActor func testImagePreviewAndShareConnectionReplacement() {
        let app = openArtifact("chart.png")
        // The fixture is a three-bar image. Count its known colors in actual
        // rendered pixels, so a supported-type check or empty QL view cannot pass.
        let rendered = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            MainActor.assumeIsolated { self.hasChartPixels(app.screenshot().image) }
        }, object: nil)
        let result = XCTWaiter.wait(for: [rendered], timeout: 15)
        capture("Native chart image preview", app: app)
        XCTAssertEqual(result, .completed, "Quick Look must display all three bars.")
        tapOutput("artifact-share", label: "Share", in: app)
        XCTAssertTrue(shareCopy(in: app).waitForExistence(timeout: 5))
        capture("Native image Share", app: app)
        assertConnectionReplacement(in: app)
    }

    @MainActor private func assertConnectionReplacement(in app: XCUIApplication) {
        // Open through the system in the existing scene, not app.open/launch.
        XCUIDevice.shared.system.open(URL(string:
            "t3code://pair?url=https%3A%2F%2Freplacement.example&token=demo")!)
        let replaced = app.navigationBars["Pair with your Mac"].waitForExistence(timeout: 8)
        capture("Connection review replaces preview and native children", app: app)
        XCTAssertTrue(replaced)
        XCTAssertFalse(app.buttons["artifact-save"].exists)
        XCTAssertFalse(app.buttons["artifact-share"].exists)
        XCTAssertFalse(filesPicker(in: app).exists)
        XCTAssertFalse(app.textFields["DOCPicker.filenameTextField"].exists)
        XCTAssertTrue(app.otherElements["ActivityListView"].firstMatch.waitForNonExistence(timeout: 5),
                      "Connection replacement must retire native Share too.")
        let reviewed = app.staticTexts["https://replacement.example"].waitForExistence(timeout: 5)
        capture("Connection replaces artifact presentation", app: app)
        XCTAssertTrue(reviewed)
        app.buttons["Cancel"].tap()
        let returned = app.descendants(matching: .any).matching(identifier: "chat-transcript").firstMatch.waitForExistence(timeout: 5)
        capture("Transcript after canceling replacement connection", app: app)
        XCTAssertTrue(returned)
        XCTAssertFalse(app.buttons["artifact-save"].exists, "The retired preview must not reappear.")
    }

    private func hasChartPixels(_ image: UIImage) -> Bool {
        guard let source = image.cgImage else { return false }
        let width = source.width, height = source.height
        var bytes = [UInt8](repeating: 0, count: width * height * 4)
        let drawn = bytes.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(data: buffer.baseAddress, width: width, height: height,
                                          bitsPerComponent: 8, bytesPerRow: width * 4,
                                          space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            context.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        guard drawn else { return false }
        let colors = [(34, 197, 94), (99, 102, 241), (56, 189, 248)]
        var counts = [0, 0, 0]
        for offset in stride(from: 0, to: bytes.count, by: 4) {
            for (index, color) in colors.enumerated() {
                if abs(Int(bytes[offset]) - color.0) <= 10 &&
                    abs(Int(bytes[offset + 1]) - color.1) <= 10 &&
                    abs(Int(bytes[offset + 2]) - color.2) <= 10 { counts[index] += 1 }
            }
        }
        return counts.allSatisfy { $0 > 100 }
    }

}
