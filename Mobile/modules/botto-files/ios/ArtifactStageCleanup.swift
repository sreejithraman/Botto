import Foundation

func removeAbandonedArtifactStages(in root: URL, files: FileManager = .default) {
    let keys: Set<URLResourceKey> = [.isSymbolicLinkKey, .isDirectoryKey]
    func isRealDirectory(_ url: URL) -> Bool {
        guard let values = try? url.resourceValues(forKeys: keys) else { return false }
        return values.isDirectory == true && values.isSymbolicLink == false
    }
    guard isRealDirectory(root),
          let entries = try? files.contentsOfDirectory(at: root, includingPropertiesForKeys: Array(keys))
    else { return }
    for entry in entries where UUID(uuidString: entry.lastPathComponent) != nil && isRealDirectory(entry) {
        try? files.removeItem(at: entry)
    }
}
