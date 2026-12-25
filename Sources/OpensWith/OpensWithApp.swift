import SwiftUI
import AppKit

@main
struct OpensWithApp: App {
    /// Owned by the App so the "Check for Updates…" command can reach it.
    @StateObject private var updater = AppUpdater()

    init() {
        // When launched via `swift run` (no .app bundle), the process defaults
        // to a non-UI activation policy and the window never foregrounds.
        // Force regular activation so the window appears and the app shows in
        // the Dock + app switcher.
        NSApplication.shared.setActivationPolicy(.regular)
        NSApplication.shared.activate(ignoringOtherApps: true)
    }

    var body: some Scene {
        WindowGroup("OpensWith") {
            RootView()
        }
        .defaultSize(width: 1180, height: 760)
        .commands {
            CommandGroup(replacing: .appInfo) {
                Button("About OpensWith") {
                    AboutPanel.show()
                }
                Button("Check for Updates…") {
                    updater.checkForUpdates()
                }
                .disabled(!updater.canCheckForUpdates)
            }
        }
    }
}
