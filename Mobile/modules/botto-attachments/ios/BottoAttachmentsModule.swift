import ExpoModulesCore
import Foundation
import ImageIO
import UIKit
import UniformTypeIdentifiers

public final class BottoAttachmentsModule: Module {
    // Only the main queue captures or retires these providers. The read takes its own reference.
    private var providers: [String: PastedFile] = [:]

    public func definition() -> ModuleDefinition {
        Name("BottoAttachments")

        View(AttachmentPasteControl.self) {
            Events("onPaste")
            Prop("enabled") { (view: AttachmentPasteControl, enabled: Bool) in
                view.pasteEnabled = enabled
            }
            Prop("tint") { (view: AttachmentPasteControl, tint: UIColor?) in
                view.tint = tint ?? .secondaryLabel
            }
            Prop("fill") { (view: AttachmentPasteControl, fill: UIColor?) in
                view.fill = fill ?? .systemBackground
            }
        }

        AsyncFunction("capturePaste") { (offer: String, limit: Int, promise: Promise) in
            let items = AttachmentPasteControl.offers.removeValue(forKey: offer) ?? []
            var files: [[String: String]] = []
            var textProvider: NSItemProvider?
            for provider in items {
                if let file = PastedFile(provider) {
                    if files.count < limit {
                        let id = UUID().uuidString
                        self.providers[id] = file
                        files.append(["id": id, "name": file.name, "mimeType": file.mimeType])
                    }
                } else if textProvider == nil &&
                            (provider.canLoadObject(ofClass: NSString.self) || provider.canLoadObject(ofClass: NSURL.self)) {
                    textProvider = provider
                }
            }
            let captured = files
            let complete: (String?) -> Void = { text in
                var result: [String: Any] = ["files": captured]
                result["text"] = text
                promise.resolve(result)
            }
            if let textProvider, textProvider.canLoadObject(ofClass: NSString.self) {
                textProvider.loadObject(ofClass: NSString.self) { item, _ in complete(item as? String) }
            } else if let textProvider {
                textProvider.loadObject(ofClass: NSURL.self) { item, _ in
                    let url = item as? URL
                    complete(url?.isFileURL == false ? url?.absoluteString : nil)
                }
            } else {
                complete(nil)
            }
        }.runOnQueue(.main)

        Function("discardPaste") { (offer: String) in
            DispatchQueue.main.async { AttachmentPasteControl.offers.removeValue(forKey: offer) }
        }

        AsyncFunction("copyPastedFile") { (id: String, limit: Int, promise: Promise) in
            guard let file = self.providers.removeValue(forKey: id),
                  let cache = self.appContext?.fileSystem?.cachesDirectory else {
                promise.reject("ERR_ATTACHMENT_READ", "Couldn’t read what you pasted. Try copying it again.")
                return
            }
            file.copy(to: URL(fileURLWithPath: cache, isDirectory: true), limit: limit, promise: promise)
        }.runOnQueue(.main)

        Function("discardPastedFile") { (id: String) in
            DispatchQueue.main.async { self.providers.removeValue(forKey: id) }
        }

        AsyncFunction("thumbnail") { (uri: String, mimeType: String) -> String? in
            guard let url = URL(string: uri), url.isFileURL else { return nil }
            return AttachmentThumbnail.make(url, mimeType: mimeType)
        }.runOnQueue(.global(qos: .userInitiated))
    }
}

/// UIKit authorizes the item providers passed to a user-tapped paste control.
private final class AttachmentPasteControl: ExpoView {
    static var offers: [String: [NSItemProvider]] = [:]
    let onPaste = EventDispatcher()
    private var control: UIPasteControl?
    private var lastOffer: String?
    var pasteEnabled = true {
        didSet { control?.isEnabled = pasteEnabled }
    }
    /// The Add glyph's ink on the composer's own opaque fill, so it reads as a bare glyph beside Add.
    /// The system checks a paste control's legibility against these two colors.
    var tint: UIColor = .secondaryLabel {
        didSet { if tint != oldValue { install() } }
    }
    var fill: UIColor = .systemBackground {
        didSet { if fill != oldValue { install() } }
    }

    required init(appContext: AppContext? = nil) {
        super.init(appContext: appContext)
        pasteConfiguration = UIPasteConfiguration(acceptableTypeIdentifiers: [
            UTType.data.identifier, UTType.fileURL.identifier, UTType.url.identifier, UTType.plainText.identifier,
        ])
        install()
    }

    /// A paste control's configuration is fixed when it is created.
    private func install() {
        control?.removeFromSuperview()
        let configuration = UIPasteControl.Configuration()
        configuration.displayMode = .iconOnly
        configuration.baseForegroundColor = tint
        configuration.baseBackgroundColor = fill
        let control = UIPasteControl(configuration: configuration)
        control.target = self
        control.isEnabled = pasteEnabled
        control.accessibilityIdentifier = "composer-paste-attachment"
        control.translatesAutoresizingMaskIntoConstraints = false
        addSubview(control)
        NSLayoutConstraint.activate([
            control.topAnchor.constraint(equalTo: topAnchor), control.bottomAnchor.constraint(equalTo: bottomAnchor),
            control.leadingAnchor.constraint(equalTo: leadingAnchor), control.trailingAnchor.constraint(equalTo: trailingAnchor),
        ])
        self.control = control
    }

    override func paste(itemProviders: [NSItemProvider]) {
        guard pasteEnabled else { return }
        if let lastOffer { Self.offers.removeValue(forKey: lastOffer) }
        let offer = UUID().uuidString
        lastOffer = offer
        Self.offers[offer] = itemProviders
        onPaste(["offer": offer])
    }

    deinit {
        if let offer = lastOffer {
            DispatchQueue.main.async { Self.offers.removeValue(forKey: offer) }
        }
    }
}

private struct PastedFile {
    private static let externalURLs = PastedFileURL(privateRoots: [
        URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true),
        Bundle.main.bundleURL,
        // Add the resolved container of each App Group if Botto gains an entitlement.
    ])
    let provider: NSItemProvider
    let type: UTType
    let fileURL: Bool
    private var loadsRawURL: Bool { fileURL && type == .data }

    init?(_ provider: NSItemProvider) {
        let types = provider.registeredTypeIdentifiers.compactMap(UTType.init)
        let fileURL = types.contains { $0.conforms(to: .fileURL) }
        let named = provider.suggestedName != nil && !types.contains { $0.conforms(to: .url) }
        if !fileURL && !named && types.contains(where: { $0.conforms(to: .text) || $0.conforms(to: .url) }) { return nil }
        let candidates = types.filter { $0.conforms(to: .data) && !$0.conforms(to: .url) }
        guard let type = candidates.first(where: { $0.preferredFilenameExtension != nil })
                ?? (named ? candidates.first : nil) ?? (fileURL ? .data : nil) else { return nil }
        self.provider = provider
        self.type = type
        self.fileURL = fileURL
    }

    var name: String { displayName(type: type, fallback: nil) }
    var mimeType: String { type.preferredMIMEType ?? "application/octet-stream" }

    private func displayName(type: UTType, fallback: String?) -> String {
        let proposed = provider.suggestedName ?? fallback ?? (type.conforms(to: .image) ? "Pasted image" : "Pasted file")
        if (proposed as NSString).pathExtension.isEmpty, let suffix = type.preferredFilenameExtension {
            return proposed + "." + suffix
        }
        return proposed
    }

    func copy(to cache: URL, limit: Int, promise: Promise) {
        if loadsRawURL {
            provider.loadItem(forTypeIdentifier: UTType.fileURL.identifier, options: nil) { item, _ in
                let url = (item as? URL) ?? (item as? Data).flatMap { URL(dataRepresentation: $0, relativeTo: nil) }
                self.finish(url, in: cache, limit: limit, promise: promise)
            }
        } else {
            // The system removes the borrowed representation when this callback returns.
            provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, _ in
                self.finish(url, in: cache, limit: limit, promise: promise)
            }
        }
    }

    private func finish(_ source: URL?, in cache: URL, limit: Int, promise: Promise) {
        do {
            guard let source, source.isFileURL else { throw CocoaError(.fileReadUnknown) }
            let scoped = source.startAccessingSecurityScopedResource()
            defer { if scoped { source.stopAccessingSecurityScopedResource() } }
            var coordinationError: NSError?
            var result: Result<[String: String]?, Error>?
            NSFileCoordinator().coordinate(readingItemAt: source, options: [], error: &coordinationError) { url in
                result = Result {
                    // A raw clipboard URL can name any file this process is allowed to read.
                    // A file representation is a temporary copy made by the system.
                    let readableURL = loadsRawURL ? Self.externalURLs.externalFile(url) : url
                    guard let readableURL else { throw CocoaError(.fileReadNoPermission) }
                    return try copyFile(readableURL, into: cache, limit: limit)
                }
            }
            if let coordinationError { throw coordinationError }
            guard let result else { throw CocoaError(.fileReadUnknown) }
            promise.resolve(try result.get())
        } catch {
            promise.reject("ERR_ATTACHMENT_READ", "Couldn’t read what you pasted. Try copying it again.")
        }
    }

    private func copyFile(_ source: URL, into cache: URL, limit: Int) throws -> [String: String]? {
        let values = try source.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey, .contentTypeKey])
        guard values.isRegularFile == true else { throw CocoaError(.fileReadUnknown) }
        if let size = values.fileSize, size > limit { return nil }
        let handle = try FileHandle(forReadingFrom: source)
        defer { try? handle.close() }
        if loadsRawURL, !Self.externalURLs.openedPathMatches(handle, checkedURL: source) {
            throw CocoaError(.fileReadNoPermission)
        }
        let bytes = try handle.read(upToCount: limit + 1) ?? Data()
        guard bytes.count <= limit else { return nil }
        let copy = cache.appendingPathComponent(UUID().uuidString)
        try bytes.write(to: copy, options: .atomic)
        let actualType = fileURL ? values.contentType ?? type : type
        return [
            "uri": copy.absoluteString,
            "name": displayName(type: actualType, fallback: fileURL ? source.lastPathComponent : nil),
            "mimeType": actualType.preferredMIMEType ?? mimeType,
        ]
    }
}

private enum AttachmentThumbnail {
    private static let edge: CGFloat = 360

    static func make(_ url: URL, mimeType: String) -> String? {
        let image: UIImage?
        if mimeType.hasPrefix("image/") {
            image = photo(url)
        } else if mimeType == "application/pdf" {
            image = pdf(url)
        } else {
            image = nil
        }
        guard let bytes = image?.jpegData(compressionQuality: 0.72) else { return nil }
        return "data:image/jpeg;base64," + bytes.base64EncodedString()
    }

    private static func photo(_ url: URL) -> UIImage? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: Int(edge),
              ] as CFDictionary) else { return nil }
        return UIImage(cgImage: thumbnail)
    }

    private static func pdf(_ url: URL) -> UIImage? {
        guard let document = CGPDFDocument(url as CFURL), !document.isEncrypted,
              let page = document.page(at: 1) else { return nil }
        let pageSize = page.getBoxRect(.cropBox).size
        let size = page.rotationAngle % 180 == 0 ? pageSize : CGSize(width: pageSize.height, height: pageSize.width)
        guard size.width > 0, size.height > 0, size.width.isFinite, size.height.isFinite else { return nil }
        let scale = edge / max(size.width, size.height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let bounds = CGRect(origin: .zero, size: CGSize(width: ceil(size.width * scale), height: ceil(size.height * scale)))
        return UIGraphicsImageRenderer(size: bounds.size, format: format).image { renderer in
            let context = renderer.cgContext
            context.setFillColor(UIColor.white.cgColor)
            context.fill(bounds)
            context.translateBy(x: 0, y: bounds.height)
            context.scaleBy(x: scale, y: -scale)
            context.concatenate(page.getDrawingTransform(.cropBox, rect: CGRect(origin: .zero, size: size), rotate: 0, preserveAspectRatio: true))
            context.drawPDFPage(page)
        }
    }
}
