import Foundation
import Testing
@testable import BottoAttachmentSources

struct PastedFileURLTests {
    @Test func refusesPrivateFilesAndTheirAliases() throws {
        let files = FileManager.default
        let root = files.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        defer { try? files.removeItem(at: root) }
        let home = root.appendingPathComponent("Containers/Data/Application/Botto", isDirectory: true)
        let bundle = root.appendingPathComponent("Containers/Bundle/Application/Botto/Botto.app", isDirectory: true)
        let group = root.appendingPathComponent("Containers/Shared/AppGroup/Botto", isDirectory: true)
        let providerStorage = root.appendingPathComponent("Containers/Shared/AppGroup/Provider/File Provider Storage", isDirectory: true)
        let downloads = root.appendingPathComponent("Downloads", isDirectory: true)
        let neighbor = home.deletingLastPathComponent().appendingPathComponent("BottoNeighbor", isDirectory: true)

        func file(in directory: URL, name: String = "notes.txt") throws -> URL {
            try files.createDirectory(at: directory, withIntermediateDirectories: true)
            let file = directory.appendingPathComponent(name)
            try Data("fixture".utf8).write(to: file)
            return file
        }

        let privateFile = try file(in: home)
        let bundleFile = try file(in: bundle)
        let groupFile = try file(in: group)
        let providerFile = try file(in: providerStorage, name: "notes")
        let externalFile = try file(in: downloads)
        let neighborFile = try file(in: neighbor)
        let symlink = downloads.appendingPathComponent("link.txt")
        try files.createSymbolicLink(at: symlink, withDestinationURL: privateFile)
        let traversal = URL(string: downloads.absoluteString + "../Containers/Data/Application/Botto/notes.txt")!
        let parentLink = downloads.appendingPathComponent("folder")
        try files.createDirectory(at: home.appendingPathComponent("child"), withIntermediateDirectories: true)
        try files.createSymbolicLink(at: parentLink, withDestinationURL: home.appendingPathComponent("child"))
        let traversalAfterLink = URL(string: downloads.absoluteString + "folder/../notes.txt")!

        let policy = PastedFileURL(privateRoots: [home, bundle, group])
        #expect(policy.externalFile(privateFile) == nil)
        #expect(policy.externalFile(bundleFile) == nil)
        #expect(policy.externalFile(groupFile) == nil)
        #expect(policy.externalFile(symlink) == nil)
        #expect(policy.externalFile(traversal) == nil)
        #expect(policy.externalFile(traversalAfterLink) == nil)
        let allowedDownload = try #require(policy.externalFile(externalFile))
        let allowedNeighbor = try #require(policy.externalFile(neighborFile))
        let allowedProviderFile = try #require(policy.externalFile(providerFile))
        #expect(try Data(contentsOf: allowedDownload) == Data("fixture".utf8))
        #expect(try Data(contentsOf: allowedNeighbor) == Data("fixture".utf8))
        #expect(try Data(contentsOf: allowedProviderFile) == Data("fixture".utf8))

        let externalHandle = try FileHandle(forReadingFrom: allowedDownload)
        let privateHandle = try FileHandle(forReadingFrom: privateFile)
        defer {
            try? externalHandle.close()
            try? privateHandle.close()
        }
        #expect(policy.openedPathMatches(externalHandle, checkedURL: allowedDownload))
        #expect(!policy.openedPathMatches(privateHandle, checkedURL: allowedDownload))
    }
}
