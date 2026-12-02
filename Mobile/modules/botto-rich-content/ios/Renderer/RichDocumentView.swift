import UIKit

// A FlatList row may be mounted long before this particular block is visible.
class TranscriptViewportView: UIView {
    var onVisibilityChange: ((Bool) -> Void)?
    private var scrollObservation: NSKeyValueObservation?
    private(set) weak var transcript: UIScrollView?
    private(set) var exposed = false

    override func didMoveToWindow() {
        super.didMoveToWindow()
        let notifications = NotificationCenter.default
        notifications.removeObserver(self, name: UIScene.didActivateNotification, object: nil)
        notifications.removeObserver(self, name: UIScene.willDeactivateNotification, object: nil)
        scrollObservation = nil
        transcript = nil
        if let scene = window?.windowScene {
            notifications.addObserver(self, selector: #selector(updateVisibility), name: UIScene.didActivateNotification, object: scene)
            notifications.addObserver(self, selector: #selector(deactivate), name: UIScene.willDeactivateNotification, object: scene)
            var ancestor = superview
            while let view = ancestor {
                if let scroll = view as? UIScrollView {
                    transcript = scroll
                    scrollObservation = scroll.observe(\.bounds) { [weak self] _, _ in
                        MainActor.assumeIsolated { self?.updateVisibility() }
                    }
                    break
                }
                ancestor = view.superview
            }
        }
        updateVisibility()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        updateVisibility()
    }

    @objc private func deactivate() { setExposed(false) }

    @objc private func updateVisibility() {
        guard let window, window.windowScene?.activationState == .foregroundActive else { deactivate(); return }
        var visible = convert(window.bounds, from: window).intersection(bounds)
        if let transcript { visible = visible.intersection(convert(transcript.bounds, from: transcript)) }
        setExposed(!visible.isNull && !visible.isEmpty && !isHidden)
    }

    private func setExposed(_ value: Bool) {
        guard exposed != value else { return }
        exposed = value
        visibilityChanged()
    }
    func visibilityChanged() { onVisibilityChange?(exposed) }
}

final class RichDocumentView: TranscriptViewportView {
    var document: NativeReplyDocument?
    var expanded = false
    var heightChanged: ((CGFloat) -> Void)?
    private var surface: RichSurfaceHost?
    private var lastHeight: CGFloat?
    private var previousMeasurement: (block: ExactReplyBlock, occurrence: Data, height: CGFloat)?
    private static var scopeKey: UInt8 = 0

    private func currentScope() -> RichReplyPresentations {
        guard let transcript else { return RichReplyPresentations() }
        if let saved = objc_getAssociatedObject(transcript, &Self.scopeKey) as? RichReplyPresentations { return saved }
        let scope = RichReplyPresentations()
        objc_setAssociatedObject(transcript, &Self.scopeKey, scope, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return scope
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        applyDocument()
    }

    func applyDocument() {
        guard window != nil, let document, let format = ReplyContent.Format(rawValue: document.format),
              !document.occurrence.isEmpty,
              document.source.utf8.count <= ReplyContent.previewByteLimit(for: format) else {
            if window == nil, let surface, let lastHeight, !expanded {
                previousMeasurement = (surface.exact, surface.occurrence, lastHeight)
            } else if window != nil { previousMeasurement = nil }
            removeSurface()
            return
        }
        let block = ReplyContent.Block(id: document.offset, previewFormat: format, source: document.source,
                                      rawText: document.raw, isComplete: true)
        let exact = ExactReplyBlock(block)
        let occurrence = Data(document.occurrence.utf8)
        let hint = document.initialHeight.flatMap { $0.isFinite ? CGFloat(min(1200, max(120, $0))) : nil }
        if let surface, surface.exact == exact, surface.occurrence == occurrence,
           surface.expanded == expanded, surface.hint == hint { return }
        removeSurface()

        let retained = previousMeasurement.flatMap { $0.block == exact && $0.occurrence == occurrence ? $0.height : nil }
        previousMeasurement = nil
        let host = RichSurfaceHost(block: block, scope: currentScope(), occurrence: occurrence, expanded: expanded,
                                   hint: hint, retainedHeight: retained)
        surface = host
        host.heightChanged = { [weak self] height in
            guard let self, !self.expanded, self.lastHeight != height else { return }
            self.lastHeight = height
            self.heightChanged?(height)
        }
        var responder: UIResponder? = self
        while responder != nil && !(responder is UIViewController) { responder = responder?.next }
        if let parent = responder as? UIViewController, parent.viewIfLoaded.map(isDescendant(of:)) == true,
           !(parent is UINavigationController), !(parent is UITabBarController) {
            parent.addChild(host)
            addSubview(host.view)
            host.didMove(toParent: parent)
        } else { addSubview(host.view) }
        host.view.frame = bounds
        visibilityChanged()
    }

    private func removeSurface() {
        guard let surface else { return }
        self.surface = nil
        lastHeight = nil
        surface.retire()
        surface.willMove(toParent: nil)
        surface.view.removeFromSuperview()
        surface.removeFromParent()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        surface?.view.frame = bounds
    }

    override func visibilityChanged() { surface?.visible = exposed }
}

struct NativeReplyDocument {
    let occurrence: String
    let offset: Int
    let format: String
    let source: String
    let raw: String
    let initialHeight: Double?
}
