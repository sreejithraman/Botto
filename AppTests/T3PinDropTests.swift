import Testing
import CoreGraphics
@testable import Botto

@Suite struct T3PinDropTests {
    let pins = ["a", "b", "c"]

    @Test func anUnpinnedSpacePinsIntoTheGapItIsDroppedIn() {
        #expect(T3PinDrop.place("x", at: 0, among: pins) == .pin(before: "a"))
        #expect(T3PinDrop.place("x", at: 2, among: pins) == .pin(before: "c"))
        #expect(T3PinDrop.place("x", at: 3, among: pins) == .pin(before: nil))
        #expect(T3PinDrop.place("x", at: 0, among: []) == .pin(before: nil))
    }

    @Test func aPinMovesBeforeThePinThatFollowsItsGap() {
        // Gaps count the other pins, without the one being dragged.
        #expect(T3PinDrop.place("c", at: 0, among: pins) == .move(before: "a"))
        #expect(T3PinDrop.place("a", at: 1, among: pins) == .move(before: "c"))
        #expect(T3PinDrop.place("a", at: 2, among: pins) == .move(before: nil))
    }

    @Test func aPinLetGoWhereItWasChangesNothing() {
        #expect(T3PinDrop.place("a", at: 0, among: pins) == nil)
        #expect(T3PinDrop.place("b", at: 1, among: pins) == nil)
        #expect(T3PinDrop.place("c", at: 2, among: pins) == nil)
        #expect(T3PinDrop.place("c", at: 9, among: pins) == nil)
    }

    @Test func aListMoveCountsItsDestinationBeforeTheLift() {
        // SwiftUI's onMove: moving "a" below "b" reports destination 2.
        #expect(T3PinDrop.move(from: 0, to: 2, among: pins) == .move(before: "c"))
        #expect(T3PinDrop.move(from: 0, to: 3, among: pins) == .move(before: nil))
        #expect(T3PinDrop.move(from: 2, to: 0, among: pins) == .move(before: "a"))
        #expect(T3PinDrop.move(from: 1, to: 1, among: pins) == nil)
        #expect(T3PinDrop.move(from: 1, to: 2, among: pins) == nil)
        #expect(T3PinDrop.move(from: 5, to: 0, among: pins) == nil)
    }

    @Test func aPinStepsOnePlaceUpOrDown() {
        #expect(T3PinDrop.step("b", by: -1, among: pins) == .move(before: "a"))
        #expect(T3PinDrop.step("b", by: 1, among: pins) == .move(before: nil))
        #expect(T3PinDrop.step("a", by: 1, among: pins) == .move(before: "c"))
        #expect(T3PinDrop.step("a", by: -1, among: pins) == nil)
        #expect(T3PinDrop.step("c", by: 1, among: pins) == nil)
        #expect(T3PinDrop.step("x", by: 1, among: pins) == nil)
    }

    @Test func aDropFillsTheGapPastEveryRowWhoseMiddleItClears() {
        let rows: [CGRect?] = [CGRect(x: 0, y: 0, width: 10, height: 40), CGRect(x: 0, y: 50, width: 10, height: 40)]
        #expect(T3PinDrop.slot(at: 5, among: rows) == 0)
        #expect(T3PinDrop.slot(at: 25, among: rows) == 1)
        #expect(T3PinDrop.slot(at: 69, among: rows) == 1)
        #expect(T3PinDrop.slot(at: 71, among: rows) == 2)
        #expect(T3PinDrop.slot(at: 71, among: []) == 0)
    }

    @Test func rowsALazyListHasNotShownKeepTheirPlaceInTheOrder() {
        let shown = CGRect(x: 0, y: 100, width: 10, height: 40)
        // Scrolled down: the first two pins are above the list's view.
        #expect(T3PinDrop.slot(at: 90, among: [nil, nil, shown]) == 2)
        #expect(T3PinDrop.slot(at: 130, among: [nil, nil, shown]) == 3)
        // Scrolled up: the last pins are below it, so a drop under the shown one lands right after it.
        #expect(T3PinDrop.slot(at: 130, among: [shown, nil, nil]) == 1)
        #expect(T3PinDrop.slot(at: 90, among: [nil, shown, nil]) == 1)
    }

    @Test func aDropAppliedGivesTheOrderToWaitFor() {
        #expect(T3PinDrop.pin(before: "b").applied(to: pins, moving: "x") == ["a", "x", "b", "c"])
        #expect(T3PinDrop.pin(before: nil).applied(to: pins, moving: "x") == ["a", "b", "c", "x"])
        #expect(T3PinDrop.move(before: "a").applied(to: pins, moving: "c") == ["c", "a", "b"])
        #expect(T3PinDrop.move(before: nil).applied(to: pins, moving: "a") == ["b", "c", "a"])
        #expect(T3PinDrop.unpin.applied(to: pins, moving: "b") == ["a", "c"])
    }
}
