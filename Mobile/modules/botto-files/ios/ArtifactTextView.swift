import ExpoModulesCore
import UIKit

/// TextKit 2 lays out the visible region of a selectable, read-only document.
final class ArtifactTextView: ExpoView {
    private let reader = UITextView(usingTextLayoutManager: true)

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
        reader.text = text
    }
}
