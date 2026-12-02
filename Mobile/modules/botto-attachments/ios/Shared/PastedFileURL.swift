import Foundation

struct PastedFileURL: Sendable {
    let home: URL
    let bundle: URL

    func externalFile(_ url: URL) -> URL? {
        guard let path = canonicalPath(url),
              let homePath = canonicalPath(home),
              let bundlePath = canonicalPath(bundle) else { return nil }
        let folded = path.lowercased()
        // The data container and bundle move between simulator and device. App groups
        // use the Shared/AppGroup directory and Botto has no group entitlement today.
        for root in [homePath, bundlePath].map({ $0.lowercased() }) {
            if folded == root || folded.hasPrefix(root + "/") { return nil }
        }
        guard !folded.contains("/containers/shared/appgroup/") else { return nil }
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
