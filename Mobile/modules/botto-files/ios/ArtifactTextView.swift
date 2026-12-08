import ExpoModulesCore
import UIKit

/// TextKit 2 lays out the visible region of a selectable, read-only document.
final class ArtifactTextView: ExpoView {
    private let reader = ArtifactReadingTextView(usingTextLayoutManager: true)
    private var longDocument: NSString?
    private var spokenPage: (start: Int, end: Int?, offset: CGPoint)?

    required init(appContext: AppContext? = nil) {
        super.init(appContext: appContext)
        reader.frame = bounds
        reader.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        reader.backgroundColor = .clear
        reader.textColor = .label
        reader.font = .preferredFont(forTextStyle: .body)
        reader.adjustsFontForContentSizeCategory = true
        reader.isEditable = false
        reader.isSelectable = true
        reader.isDirectionalLockEnabled = true
        reader.dataDetectorTypes = []
        reader.textContainerInset = UIEdgeInsets(top: 16, left: 20, bottom: 20, right: 20)
        reader.textContainer.lineFragmentPadding = 0
        reader.contentInsetAdjustmentBehavior = .never
        reader.alwaysBounceVertical = true
        reader.accessibilityIdentifier = "artifact-text"
        addSubview(reader)
    }

    func setMonospaced(_ enabled: Bool) {
        let preferred = UIFont.preferredFont(forTextStyle: .body, compatibleWith: traitCollection)
        if enabled, let descriptor = preferred.fontDescriptor.withDesign(.monospaced) {
            reader.font = UIFont(descriptor: descriptor, size: 0)
        } else {
            reader.font = preferred
        }
    }

    func show(_ text: String) {
        // UIKit creates a separate accessibility element for each paragraph.
        // For long documents expose the viewport instead of enumerating the file.
        let document = text as NSString
        spokenPage = nil
        longDocument = document.length > 8_192 ? document : nil
        reader.accessibilityElementsHidden = longDocument != nil
        isAccessibilityElement = longDocument != nil
        accessibilityIdentifier = longDocument != nil ? "artifact-text" : nil
        accessibilityTraits = longDocument != nil ? [.staticText, .causesPageTurn] : []
        reader.install(text, length: document.length)
    }

    override var accessibilityValue: String? {
        get {
            guard let document = longDocument else { return super.accessibilityValue }
            let range = excerpt(in: document)
            guard !range.isEmpty else { return nil }
            return document.substring(with: NSRange(location: range.lowerBound, length: range.count))
        }
        set { super.accessibilityValue = newValue }
    }

    override func accessibilityScroll(_ direction: UIAccessibilityScrollDirection) -> Bool {
        guard let document = longDocument else { return super.accessibilityScroll(direction) }
        let range = excerpt(in: document)
        let start: Int
        let end: Int?
        switch direction {
        case .down, .next:
            guard !range.isEmpty, range.upperBound < document.length else { return false }
            start = range.upperBound
            end = nil
        case .up, .previous:
            guard range.lowerBound > 0 else { return false }
            let preceding = reader.offset(atY: reader.bounds.minY - reader.bounds.height, trailing: false)
            // A page split within a wide viewport can advance without moving
            // its top line. Keep reverse turns local to the text just spoken.
            let proposed = min(preceding ?? 0, range.lowerBound - max(1, range.count))
            start = ArtifactTextExcerpt.previousStart(in: document, proposed: proposed, end: range.lowerBound)
            end = range.lowerBound
        default: return false
        }
        let boundary = ArtifactTextExcerpt.range(in: document, from: start, through: start).lowerBound
        reader.reveal(offset: boundary)
        spokenPage = (start: boundary, end: end, offset: reader.contentOffset)
        UIAccessibility.post(notification: .pageScrolled, argument: accessibilityValue)
        return true
    }

    private func excerpt(in document: NSString) -> Range<Int> {
        let anchor = spokenPage.flatMap { $0.offset == reader.contentOffset ? $0 : nil }
        let start = anchor?.start ?? reader.offset(atY: reader.bounds.minY, trailing: false) ?? 0
        let bottom = reader.offset(atY: reader.bounds.maxY, trailing: true) ?? document.length
        // At the scroll bounds, the previous/next boundary can be on the
        // first or last visible line. Still expose at least that scalar.
        let end = anchor?.end ?? max(start + 2, bottom)
        return ArtifactTextExcerpt.range(in: document, from: start, through: end)
    }
}

/// Stores a character anchor before UIKit reflows the selected document.
private final class ArtifactReadingTextView: UITextView {
    private struct Anchor {
        let position: Int
        let displacement: CGFloat
        let selection: NSRange
    }

    private var pendingAnchor: Anchor?
    private var lastAnchor: Anchor?
    private var lastSize = CGSize.zero
    private var lastFontSize: CGFloat = 0
    private var documentLength = 0
    private var restoring = false

    func install(_ value: String, length: Int) {
        pendingAnchor = nil
        lastAnchor = nil
        lastSize = .zero
        documentLength = length
        text = value
        selectedRange = NSRange(location: 0, length: 0)
        setContentOffset(.zero, animated: false)
    }

    override var bounds: CGRect {
        willSet { if bounds.size != newValue.size { rememberAnchor() } }
    }

    override var frame: CGRect {
        willSet { if frame.size != newValue.size { rememberAnchor() } }
    }

    func offset(atY y: CGFloat, trailing: Bool) -> Int? {
        let x = trailing ? bounds.maxX - textContainerInset.right : bounds.minX + textContainerInset.left
        return closestPosition(to: CGPoint(x: x, y: max(y, textContainerInset.top)))
            .map { offset(from: beginningOfDocument, to: $0) }
    }

    func reveal(offset: Int, displacement: CGFloat = 0) {
        guard let position = position(from: beginningOfDocument, offset: min(offset, documentLength)) else { return }
        let top = adjustedContentInset.top
        let y = caretRect(for: position).minY - displacement - top
        guard y.isFinite else { return }
        let maximum = max(-top, contentSize.height - bounds.height + adjustedContentInset.bottom)
        setContentOffset(CGPoint(x: contentOffset.x, y: min(maximum, max(-top, y))), animated: false)
    }

    private func rememberAnchor() {
        guard !restoring, pendingAnchor == nil else { return }
        pendingAnchor = currentAnchor() ?? lastAnchor
    }

    private func currentAnchor() -> Anchor? {
        guard bounds.width > 0, bounds.height > 0, documentLength > 0,
              let position = closestPosition(to: CGPoint(x: bounds.minX + textContainerInset.left + 1,
                                                         y: bounds.minY + adjustedContentInset.top + 1)) else { return nil }
        let rect = caretRect(for: position)
        guard rect.minY.isFinite else { return nil }
        return Anchor(position: offset(from: beginningOfDocument, to: position),
                      displacement: rect.minY - contentOffset.y - adjustedContentInset.top, selection: selectedRange)
    }

    override func layoutSubviews() {
        if !restoring, pendingAnchor == nil, lastSize != .zero,
           (lastSize != bounds.size || lastFontSize != font?.pointSize) {
            pendingAnchor = lastAnchor
        }
        super.layoutSubviews()
        if !restoring, let anchor = pendingAnchor, bounds.width > 0, bounds.height > 0 {
            pendingAnchor = nil
            restoring = true
            if let manager = textLayoutManager, let content = manager.textContentManager,
               let end = content.location(content.documentRange.location, offsetBy: min(anchor.position + 1, documentLength)),
               let prefix = NSTextRange(location: content.documentRange.location, end: end) {
                // Estimated fragments can't recover the old passage after rewrap.
                manager.ensureLayout(for: prefix)
            }
            if selectedRange != anchor.selection { selectedRange = anchor.selection }
            reveal(offset: anchor.position, displacement: anchor.displacement)
            restoring = false
        }
        lastSize = bounds.size
        lastFontSize = font?.pointSize ?? 0
        if !restoring { lastAnchor = currentAnchor() }
    }
}
