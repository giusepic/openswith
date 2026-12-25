import XCTest
@testable import OpensWith

@MainActor
final class AppUpdaterTests: XCTestCase {
    func test_startsOnlyWithIdentifierFeedAndKey() {
        func can(_ id: String?, _ feed: String?, _ key: String?) -> Bool {
            UpdaterConfiguration.canStart(bundleIdentifier: id, feedURL: feed, publicKey: key)
        }
        XCTAssertTrue(can("com.example.app", "https://example.com/appcast.xml", "key"))
        XCTAssertFalse(can(nil, "https://example.com/appcast.xml", "key"))
        XCTAssertFalse(can("com.example.app", nil, "key"))
        XCTAssertFalse(can("com.example.app", "https://example.com/appcast.xml", nil))
        XCTAssertFalse(can("com.example.app", " ", "key"))
        XCTAssertFalse(can("com.example.app", "https://example.com/appcast.xml", ""))
    }

    func test_unconfiguredBundleNeverOffersACheck() {
        let updater = AppUpdater(bundle: .main)   // the test runner: no feed address, no key
        XCTAssertFalse(updater.canCheckForUpdates)
        updater.checkForUpdates()                 // must do nothing, not crash
        XCTAssertFalse(updater.canCheckForUpdates)
    }
}
