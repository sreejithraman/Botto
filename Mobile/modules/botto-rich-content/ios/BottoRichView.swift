import ExpoModulesCore
import UIKit

// A FlatList row may be mounted long before this particular block is visible.
class TranscriptViewportView: ExpoView {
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
    func visibilityChanged() {}
}

// This marker observes only native geometry. It never owns a document or WebKit.
final class FileViewportView: TranscriptViewportView {
    let onExposure = EventDispatcher()
    override func visibilityChanged() { onExposure(["visible": exposed]) }
}

final class BottoRichView: TranscriptViewportView {
    var document: PreviewDocument?
    var expanded = false
    var paused = false { didSet { visibilityChanged() } }
    private var surface: RichSurfaceHost?
    private var lastHeight: CGFloat?
    private static let scopes = NSMapTable<UIScrollView, RichReplyPresentations>.weakToStrongObjects()

    override func didMoveToWindow() {
        super.didMoveToWindow()
        applyDocument()
    }

    func applyDocument() {
        guard window != nil, let document, let format = ReplyContent.Format(rawValue: document.format),
              !document.occurrence.isEmpty,
              document.source.utf8.count <= ReplyContent.previewByteLimit(for: format) else {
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

        var scope = RichReplyPresentations()
        if let transcript {
            if let saved = Self.scopes.object(forKey: transcript) { scope = saved }
            else { Self.scopes.setObject(scope, forKey: transcript) }
        }
        let host = RichSurfaceHost(block: block, scope: scope, occurrence: occurrence, expanded: expanded, hint: hint)
        surface = host
        host.heightChanged = { [weak self] height in
            guard let self, !self.expanded, self.lastHeight != height else { return }
            self.lastHeight = height
            self.setStyleSize(nil, height: NSNumber(value: Double(height)))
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

    override func visibilityChanged() { surface?.visible = exposed && !paused }
}
