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

        AsyncFunction("capturePaste") { (limit: Int) -> [String: Any] in
            let pasteboard = UIPasteboard.general
            var files: [[String: String]] = []
            let items = pasteboard.itemProviders
            var includesText = items.isEmpty
            for provider in items {
                if let file = PastedFile(provider) {
                    if files.count < limit {
                        let id = UUID().uuidString
                        self.providers[id] = file
                        files.append(["id": id, "name": file.name, "mimeType": file.mimeType])
                    }
                } else {
                    includesText = true
                }
            }
            var result: [String: Any] = ["files": files]
            if includesText {
                result["text"] = pasteboard.string ?? pasteboard.url.flatMap { $0.isFileURL ? nil : $0.absoluteString }
            }
            return result
        }.runOnQueue(.main)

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

private struct PastedFile {
    let provider: NSItemProvider
    let type: UTType
    let fileURL: Bool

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
        if fileURL {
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
                result = Result { try copyFile(url, into: cache, limit: limit) }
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
