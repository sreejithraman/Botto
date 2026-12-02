// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "BottoContinuity",
    platforms: [.macOS(.v15), .iOS(.v18)],
    targets: [
        .target(name: "BottoContinuityShared", path: "ios/Shared"),
        .testTarget(name: "BottoContinuityTests", dependencies: ["BottoContinuityShared"], path: "Tests"),
    ]
)
