import AppKit

/// What the standard About panel shows beyond the icon, name and version it reads from the bundle.
/// The links open in the browser, so the app makes no connection of its own (ADR 0010).
enum AboutPanel {
    private static let links = [
        ("GitHub", "https://github.com/giusepic/openswith"),
        ("Report an issue", "https://github.com/giusepic/openswith/issues"),
        ("Buy me a coffee", "https://buymeacoffee.com/giusepic"),
    ]

    static var options: [NSApplication.AboutPanelOptionKey: Any] {
        [
            // Without this, macOS repeats the version as the build number: "1.1.1 (1.1.1)".
            .version: "",
            .credits: credits,
            // AppKit documents this key but has no Swift constant for it.
            NSApplication.AboutPanelOptionKey(rawValue: "Copyright"):
                "© 2026 Giuseppe d'Apolito · MIT License",
        ]
    }

    @MainActor
    static func show() {
        NSApplication.shared.orderFrontStandardAboutPanel(options: options)
        NSApplication.shared.activate(ignoringOtherApps: true)
    }

    private static var credits: NSAttributedString {
        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = .center
        paragraph.paragraphSpacing = 6
        let style: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: NSFont.smallSystemFontSize),
            .foregroundColor: NSColor.labelColor,
            .paragraphStyle: paragraph,
        ]

        let text = NSMutableAttributedString(
            string: "See and change which app opens each file type.\n", attributes: style
        )
        for (index, (name, address)) in links.enumerated() {
            if index > 0 {
                text.append(NSAttributedString(string: "  ·  ", attributes: style))
            }
            var linkStyle = style
            linkStyle[.link] = URL(string: address)
            text.append(NSAttributedString(string: name, attributes: linkStyle))
        }
        return text
    }
}
