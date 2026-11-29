import BottoCore
import Testing

struct FileKindTests {
    @Test func bothAppsShareOneTextRule() {
        // Mac counted HTML and RTF; iPhone counted TOML, JSONL, XML and shell scripts. Both now count all of them.
        for (name, mime) in [("page.html", "text/html"), ("notes.rtf", "text/rtf"), ("config.toml", "application/octet-stream"),
                             ("events.jsonl", "application/octet-stream"), ("feed.xml", "application/xml"),
                             ("run.sh", "application/octet-stream"), ("data.csv", "text/csv"), ("notes.txt", "text/plain"),
                             ("source.swift", "application/octet-stream"), ("plain", "text/plain")] {
            #expect(FileKind(name: name, mimeType: mime) == .text, "\(name)")
        }
        #expect(FileKind(name: "plan.md", mimeType: "application/octet-stream") == .markdown)
        #expect(FileKind(name: "plot.png", mimeType: "image/png") == .image)
        for (name, mime) in [("logo.svg", "image/svg+xml"), ("report.pdf", "application/pdf"), ("page.html", "application/octet-stream"),
                             ("archive.zip", "application/zip"), ("song.mp3", "audio/mpeg")] {
            #expect(FileKind(name: name, mimeType: mime) == .other, "\(name)")
        }
    }

    @Test func onlyPlainFormatsUseNativeTextWithoutParsingHTML() {
        for (name, mime) in [("notes.txt", "text/plain"), ("source.swift", "application/octet-stream"), ("data.json", "application/json"), ("rows.csv", "text/csv"), ("plain", "text/plain")] {
            #expect(FileKind.isPlainText(name: name, mimeType: mime))
        }
        for (name, mime) in [("page.html", "text/plain"), ("notes.txt", "text/html"), ("rich.rtf", "text/rtf"), ("chart.svg", "image/svg+xml"), ("report.pdf", "application/pdf"), ("photo.png", "image/png")] {
            #expect(!FileKind.isPlainText(name: name, mimeType: mime))
        }
    }
}
