// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "BottoPush",
    platforms: [.macOS(.v15), .iOS(.v18)],
    targets: [
        .target(name: "BottoPushShared", path: "ios/Shared"),
        .testTarget(name: "BottoPushTests", dependencies: ["BottoPushShared"], path: "Tests"),
    ]
)
