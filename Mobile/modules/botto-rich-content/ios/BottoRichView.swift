import ExpoModulesCore
import UIKit

final class BottoRichView: ExpoView {
    let preview = RichDocumentView()

    required init(appContext: AppContext? = nil) {
        super.init(appContext: appContext)
        preview.heightChanged = { [weak self] height in
            self?.setStyleSize(nil, height: NSNumber(value: Double(height)))
        }
        addSubview(preview)
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        preview.frame = bounds
    }
}

final class FileViewportView: ExpoView {
    let onExposure = EventDispatcher()
    private let marker = TranscriptViewportView()

    required init(appContext: AppContext? = nil) {
        super.init(appContext: appContext)
        marker.onVisibilityChange = { [weak self] visible in self?.onExposure(["visible": visible]) }
        addSubview(marker)
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        marker.frame = bounds
    }
}
