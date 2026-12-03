import ExpoModulesCore
import UIKit

final class ArtifactImageView: ExpoView {
    let onZoomChanged = EventDispatcher()
    let onDecodeFailed = EventDispatcher()
    var filename = "" {
        didSet { scroll?.imageView.accessibilityLabel = filename }
    }
    private var file: URL?
    private var scroll: ArtifactImageScrollView?

    func show(_ uri: URL?) {
        guard file != uri else { return }
        file = uri
        scroll?.removeFromSuperview()
        scroll = nil
        guard let uri else {
            onDecodeFailed([:])
            return
        }
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let image = UIImage(contentsOfFile: uri.path)
            DispatchQueue.main.async { [weak self] in
                guard let self, file == uri else { return }
                guard let image, image.size.width > 0, image.size.height > 0 else {
                    onDecodeFailed([:])
                    return
                }
                let view = ArtifactImageScrollView(image: image) { [weak self] zoomed in
                    self?.onZoomChanged(["zoomed": zoomed])
                }
                view.frame = bounds
                view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                view.imageView.accessibilityLabel = filename
                scroll = view
                addSubview(view)
            }
        }
    }
}

/// Matches the native reader's fitted image, pinch and 2.5× double tap.
private final class ArtifactImageScrollView: UIScrollView, UIScrollViewDelegate {
    let imageView: UIImageView
    private var fittedSize = CGSize.zero
    private let zoomChanged: (Bool) -> Void

    init(image: UIImage, zoomChanged: @escaping (Bool) -> Void) {
        imageView = UIImageView(image: image)
        self.zoomChanged = zoomChanged
        super.init(frame: .zero)
        delegate = self
        addSubview(imageView)
        contentSize = image.size
        showsHorizontalScrollIndicator = false
        showsVerticalScrollIndicator = false
        contentInsetAdjustmentBehavior = .never
        decelerationRate = .fast
        imageView.isAccessibilityElement = true
        imageView.accessibilityTraits = .image
        let doubleTap = UITapGestureRecognizer(target: self, action: #selector(toggleZoom(_:)))
        doubleTap.numberOfTapsRequired = 2
        addGestureRecognizer(doubleTap)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    private var isFitted: Bool { zoomScale <= minimumZoomScale * 1.01 }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard bounds.size != fittedSize, bounds.width > 0, bounds.height > 0,
              let size = imageView.image?.size else { return }
        let wasFitted = isFitted
        fittedSize = bounds.size
        let fit = min(bounds.width / size.width, bounds.height / size.height)
        minimumZoomScale = fit
        maximumZoomScale = fit * 5
        zoomScale = wasFitted ? fit : min(max(zoomScale, fit), maximumZoomScale)
        centerImage()
    }

    func viewForZooming(in scrollView: UIScrollView) -> UIView? { imageView }

    func scrollViewDidZoom(_ scrollView: UIScrollView) {
        centerImage()
        zoomChanged(!isFitted)
    }

    private func centerImage() {
        let horizontal = max((bounds.width - contentSize.width) / 2, 0)
        let vertical = max((bounds.height - contentSize.height) / 2, 0)
        contentInset = UIEdgeInsets(top: vertical, left: horizontal, bottom: vertical, right: horizontal)
    }

    @objc private func toggleZoom(_ tap: UITapGestureRecognizer) {
        let animate = !UIAccessibility.isReduceMotionEnabled
        guard isFitted else {
            setZoomScale(minimumZoomScale, animated: animate)
            return
        }
        let enlarged = minimumZoomScale * 2.5
        let point = tap.location(in: imageView)
        let size = CGSize(width: bounds.width / enlarged, height: bounds.height / enlarged)
        zoom(to: CGRect(x: point.x - size.width / 2, y: point.y - size.height / 2,
                        width: size.width, height: size.height), animated: animate)
    }
}
