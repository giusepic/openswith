import AppKit
import XCTest
@testable import OpensWith

final class AboutPanelTests: XCTestCase {
    private func credits() throws -> NSAttributedString {
        try XCTUnwrap(AboutPanel.options[.credits] as? NSAttributedString)
    }

    func test_creditsDescribeTheAppAboveTheLinks() throws {
        XCTAssertEqual(
            try credits().string,
            "See and change which app opens each file type.\nGitHub  ·  Report an issue  ·  Buy me a coffee"
        )
    }

    func test_eachLinkNameOpensItsOwnPage() throws {
        let credits = try credits()
        var links: [String: String] = [:]
        credits.enumerateAttribute(.link, in: NSRange(location: 0, length: credits.length)) { value, range, _ in
            guard let url = value as? URL else { return }
            links[(credits.string as NSString).substring(with: range)] = url.absoluteString
        }
        XCTAssertEqual(links, [
            "GitHub": "https://github.com/giusepic/openswith",
            "Report an issue": "https://github.com/giusepic/openswith/issues",
            "Buy me a coffee": "https://buymeacoffee.com/giusepic",
        ])
    }

    func test_footerNamesTheOwnerAndLicense() {
        let copyright = NSApplication.AboutPanelOptionKey(rawValue: "Copyright")
        XCTAssertEqual(
            AboutPanel.options[copyright] as? String, "© 2026 Giuseppe d'Apolito · MIT License"
        )
    }

    /// The build number equals the version, so macOS would print "1.1.1 (1.1.1)".
    func test_buildNumberIsHidden() {
        XCTAssertEqual(AboutPanel.options[.version] as? String, "")
    }
}
