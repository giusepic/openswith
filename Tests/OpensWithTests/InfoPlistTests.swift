import XCTest

/// The packaged app's update settings. A mistake here ships an app that can't update itself.
final class InfoPlistTests: XCTestCase {
    func test_updateKeys() throws {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("Distribution/Info.plist")
        let plist = try XCTUnwrap(
            PropertyListSerialization.propertyList(from: Data(contentsOf: url), format: nil)
                as? [String: Any]
        )

        XCTAssertEqual(plist["SUFeedURL"] as? String,
                       "https://github.com/giusepic/openswith/releases/latest/download/appcast.xml")
        XCTAssertEqual(plist["SUEnableAutomaticChecks"] as? Bool, true)
        let key = try XCTUnwrap(plist["SUPublicEDKey"] as? String)
        XCTAssertEqual(Data(base64Encoded: key)?.count, 32)
        XCTAssertNil(plist["SUEnableSystemProfiling"])
        XCTAssertNil(plist["SUAutomaticallyUpdate"])
        XCTAssertEqual(plist["CFBundleVersion"] as? String,
                       plist["CFBundleShortVersionString"] as? String)
    }
}
