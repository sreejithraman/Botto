// Quick Look containment follows the native Botto reader, adapted from Hermex (MIT).
import ExpoModulesCore
import PDFKit
import QuickLook
import UIKit

public final class BottoFilesModule: Module {
    private static let stagingRoot: URL = {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("BottoArtifactReaders", isDirectory: true)
        // UIKit's app process owns all BottoFiles bridges. Sweep once before
        // this process can create any bridge roots, even after a JS reload.
        removeAbandonedArtifactStages(in: root)
        return root
    }()
    private let staging = BottoFilesModule.stagingRoot.appendingPathComponent(UUID().uuidString, isDirectory: true)
    @MainActor private var export: ArtifactExport?

    public func definition() -> ModuleDefinition {
        Name("BottoFiles")

        AsyncFunction("stage") { (name: String, bytes: ExpoModulesCore.ArrayBuffer) -> String in
            guard !name.isEmpty, name != ".", name != "..", name.utf8.count <= 200,
                  !name.unicodeScalars.contains(where: {
                      $0.properties.generalCategory == .control || $0.properties.generalCategory == .format
                  }),
                  name.rangeOfCharacter(from: CharacterSet(charactersIn: "/\\:")) == nil
            else { throw FilePresentationError.invalidName }
            let directory = self.staging.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true,
                                                    attributes: [.posixPermissions: 0o700])
            let file = directory.appending(component: name, directoryHint: .notDirectory)
            do {
                try bytes.data.write(to: file, options: [.atomic, .completeFileProtectionUnlessOpen])
            } catch {
                try? FileManager.default.removeItem(at: directory)
                throw error
            }
            return file.absoluteString
        }

        AsyncFunction("release") { (uri: URL) in
            if let file = self.stagedFile(uri) {
                try FileManager.default.removeItem(at: file.deletingLastPathComponent())
            }
        }

        AsyncFunction("stagedBytes") { (uri: URL) -> ExpoModulesCore.ArrayBuffer in
            guard let file = self.stagedFile(uri) else { throw FilePresentationError.missingFile }
            return try .copy(data: Data(contentsOf: file, options: .mappedIfSafe))
        }

        AsyncFunction("canPreview") { (uri: URL) in
            MainActor.assumeIsolated {
                guard let file = self.stagedFile(uri) else { return false }
                return QLPreviewController.canPreview(file as NSURL)
            }
        }
        .runOnQueue(.main)

        AsyncFunction("save") { (uri: URL, promise: Promise) in
            try MainActor.assumeIsolated { try self.presentExport(uri: uri, promise: promise) }
        }
        .runOnQueue(.main)

        AsyncFunction("cancelSave") { (uri: URL) in
            MainActor.assumeIsolated { self.cancelExport(uri: uri) }
        }
        .runOnQueue(.main)

        View(ArtifactQuickLookView.self) {
            Events("onZoomChanged", "onPageSwipe")
            Prop("uri") { (view, uri: URL) in view.file = self.stagedFile(uri) }
            Prop("preferPDF") { (view, preferPDF: Bool) in view.preferPDF = preferPDF }
            Prop("pagingEdges") { (view, pagingEdges: Bool) in view.pagingEdges = pagingEdges }
            OnViewDidUpdateProps { (view: ArtifactQuickLookView) in view.updatePreview() }
        }
        View(ArtifactImageView.self) {
            Events("onZoomChanged", "onDecodeFailed")
            Prop("uri") { (view, uri: URL) in view.show(self.stagedFile(uri)) }
            Prop("filename") { (view, filename: String) in view.filename = filename }
        }
        View(ArtifactTextView.self) {
            Prop("text") { (view, text: String) in view.show(text) }
            Prop("appearance") { (view, appearance: String) in
                view.overrideUserInterfaceStyle = appearance == "dark" ? .dark : .light
            }
        }
    }

    @MainActor
    private func presentExport(uri: URL, promise: Promise) throws {
        guard let file = stagedFile(uri) else { throw FilePresentationError.missingFile }
        guard export == nil,
              let presenter = appContext?.utilities?.currentViewController(),
              presenter.viewIfLoaded?.window != nil,
              !presenter.isBeingDismissed, presenter.presentedViewController == nil
        else { throw FilePresentationError.unavailable }
        let action = ArtifactExport(file: file) { [weak self] saved in
            self?.export = nil
            promise.resolve(saved)
        }
        export = action
        presenter.present(action.picker, animated: true)
        action.picker.presentationController?.delegate = action
    }

    @MainActor
    private func cancelExport(uri: URL) {
        guard let action = export, action.file == stagedFile(uri) else { return }
        guard action.picker.presentingViewController != nil else {
            action.finish(saved: false)
            return
        }
        action.picker.dismiss(animated: false) { action.finish(saved: false) }
    }

    private func stagedFile(_ uri: URL) -> URL? {
        guard uri.isFileURL, uri.host == nil || uri.host == "" || uri.host == "localhost" else { return nil }
        let file = uri.standardizedFileURL
        let parent = file.deletingLastPathComponent()
        let root = parent.deletingLastPathComponent()
        guard root.path == staging.standardizedFileURL.path,
              UUID(uuidString: parent.lastPathComponent) != nil,
              (try? file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true
        else { return nil }
        return file
    }
}

private enum FilePresentationError: LocalizedError {
    case invalidName, missingFile, unavailable

    var errorDescription: String? {
        switch self {
        case .invalidName: "Botto couldn’t prepare this filename."
        case .missingFile: "The original file is no longer available."
        case .unavailable: "Save to Files couldn’t open. Try again."
        }
    }
}

@MainActor
private final class ArtifactExport: NSObject, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    let file: URL
    let picker: UIDocumentPickerViewController
    private var completion: ((Bool) -> Void)?

    init(file: URL, completion: @escaping (Bool) -> Void) {
        self.file = file
        self.completion = completion
        picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
        super.init()
        picker.delegate = self
        picker.allowsMultipleSelection = false
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finish(saved: !urls.isEmpty)
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(saved: false) }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish(saved: false) }

    func finish(saved: Bool) {
        let resolve = completion
        completion = nil
        resolve?(saved)
    }
}

// Quick Look needs a navigation owner even when inserted in a reader page.
// The enclosing React Native reader supplies Close, paging and export actions.
final class ArtifactQuickLookView: ExpoView {
    let onZoomChanged = EventDispatcher()
    let onPageSwipe = EventDispatcher()
    var file: URL?
    var preferPDF = false
    var pagingEdges = false
    private var currentFile: URL?
    private var currentPrefersPDF = false
    private var pdf: PDFView?
    private var navigation: UINavigationController?
    private var item: ArtifactQuickLookItem?
    private lazy var leftEdge = pageEdge(direction: .right)
    private lazy var rightEdge = pageEdge(direction: .left)

    func updatePreview() {
        if currentFile != file || currentPrefersPDF != preferPDF {
            detach()
            currentFile = file
            currentPrefersPDF = preferPDF
        }
        attach()
        updateEdges()
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil { detach() }
        else { updatePreview() }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let edgeWidth = min(28, bounds.width / 2)
        leftEdge.frame = CGRect(x: bounds.minX, y: bounds.minY, width: edgeWidth, height: bounds.height)
        rightEdge.frame = CGRect(x: bounds.maxX - edgeWidth, y: bounds.minY, width: edgeWidth, height: bounds.height)
    }

    private func attach() {
        guard window != nil, let file = currentFile, navigation == nil, pdf == nil else { return }
        if currentPrefersPDF, let document = PDFDocument(url: file), !document.isEncrypted {
            let view = PDFView(frame: bounds)
            view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.backgroundColor = .clear
            view.autoScales = true
            view.document = document
            pdf = view
            addSubview(view)
            NotificationCenter.default.addObserver(self, selector: #selector(pdfZoomChanged),
                                                   name: .PDFViewScaleChanged, object: view)
            return
        }
        var responder: UIResponder? = next
        while let current = responder, !(current is UIViewController) { responder = current.next }
        guard let parent = responder as? UIViewController else { return }
        let preview = QLPreviewController()
        let item = ArtifactQuickLookItem(file: file)
        self.item = item
        preview.dataSource = item
        preview.delegate = item
        let child = ArtifactNavigationController(rootViewController: preview)
        navigation = child
        parent.addChild(child)
        child.view.frame = bounds
        child.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        addSubview(child.view)
        child.didMove(toParent: parent)
    }

    @objc private func pdfZoomChanged() {
        guard let pdf else { return }
        let fit = pdf.scaleFactorForSizeToFit
        onZoomChanged(["zoomed": fit > 0 && pdf.scaleFactor > fit * 1.01])
    }

    private func updateEdges() {
        // Quick Look's remote content can keep an edge drag from reaching the
        // React Native scroll view. Recognize it in the app-owned edge view.
        let show = pagingEdges && navigation != nil
        guard show != (leftEdge.superview != nil) else { return }
        if show {
            for edge in [leftEdge, rightEdge] {
                addSubview(edge)
            }
            setNeedsLayout()
        } else {
            leftEdge.removeFromSuperview()
            rightEdge.removeFromSuperview()
        }
    }

    private func pageEdge(direction: UISwipeGestureRecognizer.Direction) -> UIView {
        let edge = UIView()
        edge.backgroundColor = .clear
        edge.accessibilityElementsHidden = true
        let swipe = UISwipeGestureRecognizer(target: self, action: #selector(edgeSwiped(_:)))
        swipe.direction = direction
        edge.addGestureRecognizer(swipe)
        return edge
    }

    @objc private func edgeSwiped(_ gesture: UISwipeGestureRecognizer) {
        onPageSwipe(["step": gesture.direction == .left ? 1 : -1])
    }

    private func detach() {
        if let pdf {
            NotificationCenter.default.removeObserver(self, name: .PDFViewScaleChanged, object: pdf)
            pdf.removeFromSuperview()
            self.pdf = nil
        }
        leftEdge.removeFromSuperview()
        rightEdge.removeFromSuperview()
        guard let child = navigation else { return }
        child.willMove(toParent: nil)
        child.view.removeFromSuperview()
        child.removeFromParent()
        navigation = nil
        item = nil
    }
}

@MainActor
private final class ArtifactQuickLookItem: NSObject, QLPreviewControllerDataSource, QLPreviewControllerDelegate {
    let file: URL
    init(file: URL) { self.file = file }

    func numberOfPreviewItems(in controller: QLPreviewController) -> Int { 1 }

    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> any QLPreviewItem {
        file as NSURL
    }

    nonisolated func previewController(_ controller: QLPreviewController, editingModeFor previewItem: any QLPreviewItem)
        -> QLPreviewItemEditingMode { .disabled }
}

private final class ArtifactNavigationController: UINavigationController {
    override init(rootViewController: UIViewController) {
        super.init(rootViewController: rootViewController)
        keepNavigationBarHidden()
        keepToolbarHidden()
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override var isNavigationBarHidden: Bool {
        get { super.isNavigationBarHidden }
        set { keepNavigationBarHidden() }
    }

    override var isToolbarHidden: Bool {
        get { super.isToolbarHidden }
        set { keepToolbarHidden() }
    }

    override func setNavigationBarHidden(_ hidden: Bool, animated: Bool) {
        keepNavigationBarHidden()
    }

    override func setToolbarHidden(_ hidden: Bool, animated: Bool) {
        keepToolbarHidden()
    }

    private func keepNavigationBarHidden() {
        if !super.isNavigationBarHidden { super.setNavigationBarHidden(true, animated: false) }
    }

    private func keepToolbarHidden() {
        if !super.isToolbarHidden { super.setToolbarHidden(true, animated: false) }
    }
}
