// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "BottoAttachments",
    platforms: [.macOS(.v15), .iOS(.v18)],
    targets: [
        .target(name: "BottoAttachmentSources", path: "ios/Shared"),
        .testTarget(name: "BottoAttachmentSourceTests", dependencies: ["BottoAttachmentSources"], path: "Tests"),
    ]
)
