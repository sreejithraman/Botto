import Foundation
import UniformTypeIdentifiers

/// How Botto shows a file: as a Markdown page, as text, as a picture, or as a file to save or share.
public enum FileKind: Equatable, Sendable {
    case markdown, text, image, other

    public init(name: String, mimeType: String) {
        let ext = (name as NSString).pathExtension.lowercased()
        let mime = mimeType.lowercased()
        if ["md", "markdown"].contains(ext) || mime == "text/markdown" { self = .markdown }
        else if mime.hasPrefix("image/"), ext != "svg" { self = .image }
        else if Self.isText(name: name, mimeType: mimeType) { self = .text }
        else { self = .other }
    }

    /// Files shown as their text. Any `text/*` type counts, so HTML and RTF show their source.
    public static func isText(name: String, mimeType: String) -> Bool {
        let ext = (name as NSString).pathExtension.lowercased()
        return mimeType.lowercased().hasPrefix("text/") ||
            ["json", "csv", "txt", "log", "yaml", "yml", "swift", "py", "js", "ts"].contains(ext) ||
            isPlainText(name: name, mimeType: mimeType)
    }

    /// Files a text reader can show in place of a richer viewer. Rich text, HTML, and media stay with
    /// a viewer that renders them.
    public static func isPlainText(name: String, mimeType: String) -> Bool {
        let ext = (name as NSString).pathExtension.lowercased()
        let mime = String(mimeType.split(separator: ";", maxSplits: 1).first ?? "").trimmingCharacters(in: .whitespaces).lowercased()
        if ["html", "htm", "xhtml", "rtf", "rtfd", "svg"].contains(ext) ||
            ["text/html", "application/xhtml+xml", "text/rtf", "application/rtf", "text/richtext", "text/enriched"].contains(mime) ||
            mime.hasPrefix("image/") || mime.hasPrefix("audio/") || mime.hasPrefix("video/") || mime == "application/pdf" { return false }
        if let type = UTType(filenameExtension: ext) {
            if [.image, .pdf, .audio, .movie, .archive].contains(where: { type.conforms(to: $0) }) { return false }
            if [.plainText, .sourceCode, .json, .xml, .commaSeparatedText, .tabSeparatedText].contains(where: { type.conforms(to: $0) }) { return true }
        }
        return ["txt", "text", "log", "md", "markdown", "yaml", "yml", "toml", "ini", "conf", "jsonl", "ndjson"].contains(ext) ||
            mime.hasPrefix("text/") || ["application/json", "application/xml", "application/yaml", "application/x-yaml"].contains(mime) ||
            mime.hasSuffix("+json") || mime.hasSuffix("+xml")
    }
}
