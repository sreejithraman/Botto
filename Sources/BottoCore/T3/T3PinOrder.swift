import Foundation

/// Ported from Botto Desktop's pinOrder.ts and T3 v0.1.12 (MIT,
/// Desktop/vendor/t3-contracts/LICENSE). T3 compares lowercase fractional keys
/// as strings. A leading "0" places a key before every plain key.
nonisolated public enum T3PinOrder {
    public struct Assignment: Equatable, Sendable {
        public let id: String
        public let orderKey: String
    }

    public enum MoveError: LocalizedError, Equatable, Sendable {
        case invalidSource
        case invalidDestination

        public var errorDescription: String? {
            switch self {
            case .invalidSource: "Only a pinned Space can move."
            case .invalidDestination: "A pinned Space can only move before another pinned Space."
            }
        }
    }

    private static let digits = Array("abcdefghijklmnopqrstuvwxyz")
    private static let leadingTier: Character = "0"

    /// Finds a key between two neighbours. Missing bounds are open ends.
    public static func keyBetween(_ before: String?, _ after: String?) -> String? {
        let a = before ?? ""
        let b = after ?? ""
        guard a.isEmpty || isValid(a), b.isEmpty || isValid(b), b.isEmpty || a < b else { return nil }
        if b.first == leadingTier { return String(leadingTier) + midpoint(a.dropFirst(), b.dropFirst()) }
        if a.first == leadingTier { return String(leadingTier) + midpoint(a.dropFirst(), "") }
        return midpoint(a[...], b[...])
    }

    /// Evenly spread fresh keys for rewriting the pinned section.
    public static func spreadKeys(_ count: Int) -> [String] {
        guard count > 0 else { return [] }
        let radix = digits.count
        let divisor = Double(count) + 1
        var width = 2
        var space = Double(radix * radix)
        while space <= divisor * 2 {
            width += 1
            space *= Double(radix)
        }
        let step = space / divisor
        return (1...count).map { index in
            var value = Int((step * Double(index)).rounded())
            if value.isMultiple(of: radix) { value += 1 }
            var key = ""
            for _ in 0..<width {
                key.insert(digits[value % radix], at: key.startIndex)
                value /= radix
            }
            return key
        }
    }

    /// Assigns a key to the moved Space, or rewrites the section when its
    /// neighbours have no usable keys. Keys outside the shown order are reserved.
    public static func planReorder(orderedIDs: [String], keysByID: [String: String], movedID: String) -> [Assignment] {
        guard let index = orderedIDs.firstIndex(of: movedID) else { return [] }
        let shown = Set(orderedIDs)
        let reserved = Set(keysByID.compactMap { shown.contains($0.key) ? nil : $0.value })
        let before = index > 0 ? keysByID[orderedIDs[index - 1]] : nil
        let after = index < orderedIDs.count - 1 ? keysByID[orderedIDs[index + 1]] : nil
        if (index == 0 || before != nil), (index == orderedIDs.count - 1 || after != nil) {
            var key = keyBetween(before, after)
            while let candidate = key, reserved.contains(candidate) {
                key = keyBetween(candidate, after)
            }
            if let key { return [Assignment(id: movedID, orderKey: key)] }
        }
        return planRewrite(orderedIDs: orderedIDs, keysByID: keysByID, reserved: reserved)
    }

    private static func planRewrite(orderedIDs: [String], keysByID: [String: String], reserved: Set<String>) -> [Assignment] {
        let keys = spreadKeys(orderedIDs.count + reserved.count).filter { !reserved.contains($0) }
        return zip(orderedIDs, keys).compactMap { id, key in
            keysByID[id] == key ? nil : Assignment(id: id, orderKey: key)
        }
    }

    /// Keyed pins come first. Keyless pins use creation dates when available.
    public static func comparePinned(_ left: T3ChannelSummary, _ right: T3ChannelSummary) -> ComparisonResult {
        switch (left.pinOrder, right.pinOrder) {
        case let (a?, b?):
            if !a.utf16.elementsEqual(b.utf16) {
                return a.utf16.lexicographicallyPrecedes(b.utf16) ? .orderedAscending : .orderedDescending
            }
        case (.some, nil): return .orderedAscending
        case (nil, .some): return .orderedDescending
        case (nil, nil):
            let leftDate = left.createdAt ?? left.updatedAt ?? Date(timeIntervalSince1970: 0)
            let rightDate = right.createdAt ?? right.updatedAt ?? Date(timeIntervalSince1970: 0)
            if leftDate != rightDate { return rightDate.compare(leftDate) }
        }
        return left.id.localizedCompare(right.id)
    }

    public static func sortPinned(_ channels: [T3ChannelSummary]) -> [T3ChannelSummary] {
        channels.sorted { comparePinned($0, $1) == .orderedAscending }
    }

    /// Moves a live pinned Space before another live pin, or to the end.
    /// The Main Space stays in its own section and its key remains reserved.
    public static func planMove(_ channels: [T3ChannelSummary], moving id: String, before: String?) throws -> [Assignment] {
        let pinned = channels.filter { $0.isPinned && !$0.isArchived }
        var order = sortPinned(pinned.filter { !$0.isMain }).map(\.id)
        guard let source = order.firstIndex(of: id) else { throw MoveError.invalidSource }
        order.remove(at: source)
        if let before {
            guard let destination = order.firstIndex(of: before) else { throw MoveError.invalidDestination }
            order.insert(id, at: destination)
        } else {
            order.append(id)
        }
        return planReorder(orderedIDs: order, keysByID: keysByID(for: pinned), movedID: id)
    }

    /// Preserve the order of existing pins, assigning keys to the section first
    /// if needed so the new pin follows every live pin.
    public static func planNewPin(_ channels: [T3ChannelSummary], pinning id: String)
        -> (keyFirst: [Assignment], orderKey: String?) {
        let pinned = channels.filter { $0.isPinned && !$0.isArchived && $0.id != id }
        let movable = pinned.filter { !$0.isMain }
        if movable.contains(where: { $0.pinOrder == nil }) {
            let order = sortPinned(movable).map(\.id) + [id]
            return planPin(orderedIDs: order, pins: pinned, pinning: id)
        }
        let last = pinned.compactMap(\.pinOrder).max { $0.utf16.lexicographicallyPrecedes($1.utf16) }
        return ([], keyBetween(last, nil))
    }

    /// Inserts a new pin before a live pin outside Main, or appends it when `before` is nil.
    public static func planNewPin(_ channels: [T3ChannelSummary], pinning id: String, before: String? = nil) throws
        -> (keyFirst: [Assignment], orderKey: String?) {
        guard let before else { return planNewPin(channels, pinning: id) }
        guard !channels.contains(where: { $0.id == id && $0.isMain }) else { throw MoveError.invalidSource }
        let pinned = channels.filter { $0.isPinned && !$0.isArchived && $0.id != id }
        var order = sortPinned(pinned.filter { !$0.isMain }).map(\.id)
        guard let destination = order.firstIndex(of: before) else { throw MoveError.invalidDestination }
        order.insert(id, at: destination)
        return planPin(orderedIDs: order, pins: pinned, pinning: id)
    }

    private static func planPin(orderedIDs: [String], pins: [T3ChannelSummary], pinning id: String)
        -> (keyFirst: [Assignment], orderKey: String?) {
        let keys = keysByID(for: pins)
        let plan: [Assignment]
        if pins.contains(where: { !$0.isMain && $0.pinOrder == nil }) {
            let reserved = Set(pins.filter(\.isMain).compactMap(\.pinOrder))
            plan = planRewrite(orderedIDs: orderedIDs, keysByID: keys, reserved: reserved)
        } else {
            plan = planReorder(orderedIDs: orderedIDs, keysByID: keys, movedID: id)
        }
        return (plan.filter { $0.id != id }, plan.first { $0.id == id }?.orderKey)
    }

    private static func keysByID(for channels: [T3ChannelSummary]) -> [String: String] {
        Dictionary(uniqueKeysWithValues: channels.compactMap { channel in
            channel.pinOrder.map { (channel.id, $0) }
        })
    }

    private static func isValid(_ key: String) -> Bool {
        let body = key.first == leadingTier ? key.dropFirst() : key[...]
        return !body.isEmpty && body.last != digits[0] && body.allSatisfy { digits.contains($0) }
    }

    /// Midpoint of digit strings read as fractions, with "" as the open bound.
    private static func midpoint(_ lower: Substring, _ upper: Substring) -> String {
        var a = lower
        var b = upper
        var key = ""
        while true {
            if let first = b.first, (a.first ?? digits[0]) == first {
                key.append(first)
                a = a.dropFirst()
                b = b.dropFirst()
                continue
            }
            let digitA = a.first.flatMap { digits.firstIndex(of: $0) } ?? 0
            let digitB = b.first.flatMap { digits.firstIndex(of: $0) } ?? digits.count
            if digitB - digitA > 1 {
                key.append(digits[(digitA + digitB + 1) / 2])
                return key
            }
            if !b.dropFirst().isEmpty {
                key.append(digits[digitB])
                return key
            }
            key.append(digits[digitA])
            a = a.dropFirst()
            b = ""
        }
    }
}
