import Combine
import Foundation
import Sparkle

/// Whether the running bundle has what Sparkle needs.
enum UpdaterConfiguration {
    static func canStart(bundleIdentifier: String?, feedURL: String?, publicKey: String?) -> Bool {
        [bundleIdentifier, feedURL, publicKey].allSatisfy { value in
            !(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }
}

/// Owns Sparkle, which checks for, downloads and installs updates (ADR 0010).
@MainActor
final class AppUpdater: ObservableObject {
    @Published private(set) var canCheckForUpdates = false
    private let controller: SPUStandardUpdaterController?

    /// Sparkle is left unstarted in a bundle without an identifier, feed address and key, as under
    /// `swift run`: starting it there only produces an error window (ADR 0010).
    init(bundle: Bundle = .main) {
        guard UpdaterConfiguration.canStart(
            bundleIdentifier: bundle.bundleIdentifier,
            feedURL: bundle.object(forInfoDictionaryKey: "SUFeedURL") as? String,
            publicKey: bundle.object(forInfoDictionaryKey: "SUPublicEDKey") as? String
        ) else {
            controller = nil
            return
        }
        let controller = SPUStandardUpdaterController(
            startingUpdater: true, updaterDelegate: nil, userDriverDelegate: nil
        )
        self.controller = controller
        controller.updater.publisher(for: \.canCheckForUpdates)
            .assign(to: &$canCheckForUpdates)
    }

    func checkForUpdates() {
        controller?.updater.checkForUpdates()
    }
}
