// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "OpensWith",
    platforms: [.macOS(.v13)],
    dependencies: [
        // The only third-party dependency (ADR 0011).
        .package(url: "https://github.com/sparkle-project/Sparkle", exact: "2.11.1")
    ],
    targets: [
        .executableTarget(
            name: "OpensWith",
            dependencies: [.product(name: "Sparkle", package: "Sparkle")],
            path: "Sources/OpensWith",
            // Beside the binary for `swift run`, and in Contents/Frameworks inside the app.
            linkerSettings: [.unsafeFlags([
                "-Xlinker", "-rpath", "-Xlinker", "@executable_path",
                "-Xlinker", "-rpath", "-Xlinker", "@executable_path/../Frameworks",
            ])]
        ),
        .testTarget(
            name: "OpensWithTests",
            dependencies: ["OpensWith"],
            path: "Tests/OpensWithTests",
            resources: [.copy("Fixtures")]
        ),
    ]
)
