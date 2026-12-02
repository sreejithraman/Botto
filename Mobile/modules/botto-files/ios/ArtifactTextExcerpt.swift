import Foundation

/// A bounded portion of the document, measured in UIKit's UTF-16 offsets.
enum ArtifactTextExcerpt {
    static let limit = 2_048

    static func range(in text: NSString, from start: Int, through end: Int) -> Range<Int> {
        let lower = scalarStart(in: text, at: start)
        let upper = scalarStart(in: text, at: min(end, lower + limit))
        return lower..<max(lower, upper)
    }

    static func previousStart(in text: NSString, proposed: Int, end: Int) -> Int {
        let minimum = max(0, end - limit)
        let lower = scalarStart(in: text, at: max(minimum, proposed))
        return lower < minimum ? lower + 2 : lower
    }

    private static func scalarStart(in text: NSString, at offset: Int) -> Int {
        let index = min(text.length, max(0, offset))
        if index > 0, index < text.length, (0xDC00...0xDFFF).contains(text.character(at: index)) {
            return index - 1
        }
        return index
    }
}
