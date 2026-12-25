<h1 align="center">
  <img src="images/icons/openswith-256.png" width="160" height="160" alt="">
  <br>
  OpensWith
</h1>

<p align="center">See and change which apps open files and links on your Mac.</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-macOS%2013%2B-38587a" alt="Platform: macOS 13 or later">
  <img src="https://img.shields.io/badge/swift-5.9-135f9c" alt="Swift 5.9">
  <img src="https://img.shields.io/badge/version-1.1.0-38587a" alt="Version 1.1.0">
  <a href="https://buymeacoffee.com/giusepic"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-Support-yellow?logo=buymeacoffee" alt="Support: Buy me a coffee"></a>
</p>

<p align="center">
  <a href="#key-features">Key Features</a> ·
  <a href="#install--first-use">Install &amp; First Use</a> ·
  <a href="#how-it-works">How It Works</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#license">License</a>
</p>

<p align="center">
  <img src="images/screenshots/categories-light.png" width="720" alt="OpensWith showing file categories, extensions, and their default apps.">
</p>

OpensWith is free and open source, and will stay that way. If you find it useful, consider [buying me a coffee](https://buymeacoffee.com/giusepic).

## Key Features

<table cellpadding="8" cellspacing="0">
  <tbody>
    <tr valign="middle">
      <td><strong>Find what opens your files and links</strong><br>Browse registered file extensions and URL schemes by category, search for a type, and see its default app and available alternatives.</td>
    </tr>
    <tr valign="middle">
      <td><strong>See what each app opens</strong><br>Switch to Apps to browse the extensions and schemes assigned to each default app, sorted by name or count.</td>
    </tr>
    <tr valign="middle">
      <td><strong>Change defaults in one place</strong><br>Choose an alternative and select Make default. OpensWith warns you when extensions share a content type, so changing one may affect others, such as <code>.jpg</code> and <code>.jpeg</code>.</td>
    </tr>
    <tr valign="middle">
      <td><strong>Export your results</strong><br>Save the current filtered list or all entries as a CSV file.</td>
    </tr>
  </tbody>
</table>

OpensWith needs no special permissions. Its only network requests are to GitHub, to check for a new version and to download one.

## Install & First Use

### Install from GitHub

The packaged app requires **macOS 13 or later and an Apple silicon Mac** (M1 or newer). It does not support Intel Macs.

1. Download `OpensWith.zip` from the [latest GitHub release](https://github.com/giusepic/openswith/releases/latest).
2. Unzip it and drag `OpensWith.app` to `/Applications`.
3. Open the app. The release is signed and notarized, so it opens normally on first launch.

### First use

Choose a category or search for an extension, such as `.pdf`, to see its current default app and alternatives. To change the default, select an alternative, click **Make default**, and follow the system confirmation. Switch to **Apps** in the sidebar to see which types are assigned to each app.

<details>
<summary>Build from source</summary>

You need macOS 13 or later and a Swift toolchain. The only third-party dependency is [Sparkle](https://sparkle-project.org), which the first build downloads.

```bash
git clone https://github.com/giusepic/openswith.git
cd openswith
swift run OpensWith
```

Command Line Tools (`xcode-select --install`, approximately 1.5 GB) are enough for `swift build` and `swift run`. Full Xcode is needed for `swift test` because XCTest is not included with Command Line Tools.

</details>

<details>
<summary>Build a distributable <code>.app</code></summary>

```bash
./scripts/make-app.sh
```

This produces `dist/OpensWith.app` and `dist/OpensWith.zip` for the current architecture. The script builds the release, creates the app bundle, embeds Sparkle, ad-hoc signs it, and creates the ZIP. The output is gitignored; the script does not notarize it.

</details>

## How It Works

1. **Find registered types.** OpensWith reads the Launch Services database using `lsregister -dump` to enumerate registered file extensions and URL schemes. If the scan fails, it reports the failure rather than presenting a partial list.
2. **Ask macOS for the defaults.** For each extension, the app resolves its canonical content type and asks the system for its default app. An extension without a canonical type appears as “Not assigned” rather than being matched to an app-private type. URL scheme defaults are queried through `NSWorkspace`.
3. **Confirm and verify changes.** macOS handles confirmation when you change a default. OpensWith then reads the result back and reports success only when the system confirms the new default.

A cached scan appears at launch while the app refreshes the list. From version 1.1.0, OpensWith checks GitHub once a day for a new version, shows what changed, and asks before installing it; you can also choose **Check for Updates…** in the app menu. Versions 1.0.x only tell you about a new release, so download that one by hand.

## Roadmap

Here's what's planned for OpensWith.

- **Real time notifications.** Get notified when you install an app that changes your files' default opener.
- **Mac App Store.** Find the time to actually publish it on the official Mac App Store.

## Screenshots

<p align="center">
  <img src="images/screenshots/categories-light.png" alt="Browse extensions by category in light appearance">
  <br>
  <sub><em>Browse by category — light appearance.</em></sub>
</p>

<p align="center">
  <img src="images/screenshots/categories-dark.png" alt="Browse extensions by category in dark appearance">
  <br>
  <sub><em>Browse by category — dark appearance.</em></sub>
</p>

<p align="center">
  <img src="images/screenshots/apps-light.png" alt="Browse default apps in light appearance">
  <br>
  <sub><em>Browse by app — light appearance.</em></sub>
</p>

<p align="center">
  <img src="images/screenshots/apps-dark.png" alt="Browse default apps in dark appearance">
  <br>
  <sub><em>Browse by app — dark appearance.</em></sub>
</p>

## License

OpensWith is released under the [MIT License](LICENSE). You can use, modify, and redistribute the software, including for commercial purposes. Include the original copyright and permission notices in all copies or substantial portions of the software.

Copyright © 2026 Giuseppe d'Apolito. The software is provided as is, without warranty.
