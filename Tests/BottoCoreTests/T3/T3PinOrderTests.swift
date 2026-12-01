import Foundation
import Testing
@testable import BottoCore

@Suite struct T3PinOrderTests {
    private struct Fixture: Decodable {
        struct Space: Decodable {
            let id: String
            let isMain: Bool?
            let isPinned: Bool?
            let isArchived: Bool?
            let pinOrder: String?
            let createdAt: Date?

            var channel: T3ChannelSummary {
                T3ChannelSummary(id: id, title: id, isMain: isMain ?? false, isPinned: isPinned ?? true,
                                 isArchived: isArchived ?? false, isUnread: false, status: .idle,
                                 preview: "", updatedAt: nil, pinOrder: pinOrder, createdAt: createdAt)
            }
        }

        struct Assignment: Decodable {
            let id: String
            let orderKey: String

            var assignment: T3PinOrder.Assignment { .init(id: id, orderKey: orderKey) }
        }

        struct Between: Decodable {
            let before: String?
            let after: String?
            let key: String?
        }

        struct Inserts: Decodable {
            let count: Int
            let gapBefore: String
            let gapAfter: String
        }

        struct Spread: Decodable {
            let count: Int
            let width: Int
            let keys: [String]?
        }

        struct Reorder: Decodable {
            let orderedIds: [String]
            let keysById: [String: String?]
            let movedId: String
            let assignments: [Assignment]
        }

        struct Moves: Decodable {
            struct Move: Decodable {
                let moving: String
                let before: String?
                let assignments: [Assignment]?
                let error: String?
            }

            let spaces: [Space]
            let cases: [Move]
        }

        struct NewPin: Decodable {
            let spaces: [Space]
            let pinning: String
            let before: String?
            let keyFirst: [Assignment]
            let orderKey: String?
        }

        struct Sort: Decodable {
            let spaces: [Space]
            let ids: [String]
        }

        let between: [Between]
        let inserts: Inserts
        let spread: [Spread]
        let reorders: [Reorder]
        let moves: Moves
        let newPins: [NewPin]
        let sort: Sort
    }

    private func fixture() throws -> Fixture {
        let url = try #require(Bundle.module.url(forResource: "pin-order", withExtension: "json", subdirectory: "Fixtures/T3"))
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try decoder.decode(Fixture.self, from: Data(contentsOf: url))
    }

    @Test func midpointFindsKeysBetweenUsableBounds() throws {
        for entry in try fixture().between {
            #expect(T3PinOrder.keyBetween(entry.before, entry.after) == entry.key)
        }
    }

    @Test func repeatedInsertsKeepKeysInOrder() throws {
        let inserts = try fixture().inserts
        var first = try #require(T3PinOrder.keyBetween(nil, nil))
        var last = first
        var upper = inserts.gapAfter
        for _ in 0..<inserts.count {
            let front = try #require(T3PinOrder.keyBetween(nil, first))
            let end = try #require(T3PinOrder.keyBetween(last, nil))
            let gap = try #require(T3PinOrder.keyBetween(inserts.gapBefore, upper))
            #expect(front < first && last < end && inserts.gapBefore < gap && gap < upper)
            (first, last, upper) = (front, end, gap)
        }
    }

    @Test func spreadProducesDistinctUsableKeysInOrder() throws {
        for entry in try fixture().spread {
            let keys = T3PinOrder.spreadKeys(entry.count)
            #expect(keys == keys.sorted())
            #expect(Set(keys).count == entry.count)
            #expect(keys.allSatisfy { $0.count == entry.width && T3PinOrder.keyBetween($0, nil) != nil })
            if let expected = entry.keys { #expect(keys == expected) }
        }
    }

    @Test func reorderKeepsClearOfReservedKeysAndSkipsMatchingKeys() throws {
        for entry in try fixture().reorders {
            let plan = T3PinOrder.planReorder(orderedIDs: entry.orderedIds, keysByID: entry.keysById.compactMapValues { $0 },
                                              movedID: entry.movedId)
            #expect(plan == entry.assignments.map(\.assignment))
        }
    }

    @Test func onlyLivePinsOutsideMainCanMove() throws {
        let moves = try fixture().moves
        let spaces = moves.spaces.map(\.channel)
        for entry in moves.cases {
            if let expected = entry.error {
                let error = #expect(throws: T3PinOrder.MoveError.self) {
                    try T3PinOrder.planMove(spaces, moving: entry.moving, before: entry.before)
                }
                #expect(error?.errorDescription == expected)
            } else {
                let assignments = try #require(entry.assignments)
                #expect(try T3PinOrder.planMove(spaces, moving: entry.moving, before: entry.before) == assignments.map(\.assignment))
            }
        }
    }

    @Test func newPinsJoinTheEndAndGiveKeylessPinsKeysFirst() throws {
        for entry in try fixture().newPins where entry.before == nil {
            let plan = try T3PinOrder.planNewPin(entry.spaces.map(\.channel), pinning: entry.pinning, before: nil)
            #expect(plan.keyFirst == entry.keyFirst.map(\.assignment))
            #expect(plan.orderKey == entry.orderKey)
        }
    }

    @Test func newPinsJoinAtTheRequestedPosition() throws {
        for entry in try fixture().newPins where entry.before != nil {
            let plan = try T3PinOrder.planNewPin(entry.spaces.map(\.channel), pinning: entry.pinning, before: entry.before)
            #expect(plan.keyFirst == entry.keyFirst.map(\.assignment))
            #expect(plan.orderKey == entry.orderKey)
        }
    }

    @Test(arguments: ["missing", "main", "loose", "archived"])
    func newPinsRequireALiveDestinationOutsideMain(before: String) throws {
        let spaces = try fixture().moves.spaces.map(\.channel)
        #expect(throws: T3PinOrder.MoveError.invalidDestination) {
            try T3PinOrder.planNewPin(spaces, pinning: "new", before: before)
        }
    }

    @Test func mainCannotJoinTheMovablePins() throws {
        let spaces = try fixture().moves.spaces.map(\.channel)
        #expect(throws: T3PinOrder.MoveError.invalidSource) {
            try T3PinOrder.planNewPin(spaces, pinning: "main", before: "a")
        }
    }

    @Test func pinsSortByKeyThenByNewestCreation() throws {
        let entry = try fixture().sort
        #expect(T3PinOrder.sortPinned(entry.spaces.map(\.channel)).map(\.id) == entry.ids)
    }
}
