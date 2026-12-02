import ExpoModulesCore
import UIKit

/// TextKit 2 lays out the visible region of a selectable, read-only document.
final class ArtifactTextView: ExpoView {
    private let reader = UITextView(usingTextLayoutManager: true)
    private var longDocument: NSString?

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

    func show(_ text: String) {
        // UIKit creates a separate accessibility element for each paragraph.
        // For long documents expose the viewport instead of enumerating the file.
        let document = text as NSString
        longDocument = document.length > 8_192 ? document : nil
        reader.accessibilityElementsHidden = longDocument != nil
        isAccessibilityElement = longDocument != nil
        accessibilityIdentifier = longDocument != nil ? "artifact-text" : nil
        accessibilityTraits = longDocument != nil ? .staticText : []
        reader.text = text
    }

    override var accessibilityValue: String? {
        get {
            guard let document = longDocument else { return super.accessibilityValue }
            let viewport = reader.bounds
            let insets = reader.textContainerInset
            let top = CGPoint(x: viewport.minX + insets.left, y: max(viewport.minY, insets.top))
            let bottom = CGPoint(x: viewport.maxX - insets.right, y: viewport.maxY)
            let start = reader.closestPosition(to: top)
                .map { reader.offset(from: reader.beginningOfDocument, to: $0) } ?? 0
            let end = reader.closestPosition(to: bottom)
                .map { reader.offset(from: reader.beginningOfDocument, to: $0) } ?? document.length
            let length = min(2_048, document.length - start, max(0, end - start))
            guard length > 0 else { return nil }
            var units = [UInt16](repeating: 0, count: length)
            document.getCharacters(&units, range: NSRange(location: start, length: length))
            return String(decoding: units, as: UTF16.self)
        }
        set { super.accessibilityValue = newValue }
    }

    override func accessibilityScroll(_ direction: UIAccessibilityScrollDirection) -> Bool {
        guard longDocument != nil else { return super.accessibilityScroll(direction) }
        let page = reader.bounds.height * 0.9
        let step: CGFloat
        switch direction {
        case .down, .next: step = page
        case .up, .previous: step = -page
        default: return false
        }
        let offset = reader.contentOffset
        let limit = max(0, reader.contentSize.height - reader.bounds.height)
        let next = min(limit, max(0, offset.y + step))
        guard next != offset.y else { return false }
        reader.setContentOffset(CGPoint(x: offset.x, y: next), animated: false)
        UIAccessibility.post(notification: .pageScrolled, argument: accessibilityValue)
        return true
    }
}
