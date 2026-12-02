import Foundation

struct PastedFileURL: Sendable {
    let privateRoots: [URL]

    func externalFile(_ url: URL) -> URL? {
        guard let path = canonicalPath(url) else { return nil }
        let folded = path.lowercased()
        for directory in privateRoots {
            guard let root = canonicalPath(directory)?.lowercased() else { return nil }
            if folded == root || folded.hasPrefix(root + "/") { return nil }
        }
        return URL(fileURLWithPath: path)
    }

    func openedPathMatches(_ handle: FileHandle, checkedURL: URL) -> Bool {
        var path = [CChar](repeating: 0, count: Int(MAXPATHLEN))
        return path.withUnsafeMutableBufferPointer { buffer in
            guard let address = buffer.baseAddress,
                  fcntl(handle.fileDescriptor, F_GETPATH, address) == 0 else { return false }
            // Check what was opened before reading any bytes, in case an external path moved.
            return String(validatingCString: address) == checkedURL.path
        }
    }

    private func canonicalPath(_ url: URL) -> String? {
        guard url.isFileURL else { return nil }
        return url.withUnsafeFileSystemRepresentation { path -> String? in
            // Resolve each component in filesystem order, including ".." after a symlink.
            guard let path, let resolved = realpath(path, nil) else { return nil }
            defer { free(resolved) }
            return String(validatingCString: resolved)
        }
    }
}
