# Architecture

How OpensWith works, as built. The reasons are in [`decisions/`](decisions/README.md).

## Overview

```
lsregister -dump ── LSDumpParser ── LaunchServicesProbe ── AppStore ── Views
                                          │                  │  │
                         system lookups ──┘     SnapshotStore┘  └── SystemDefaultsWriter ── macOS dialog
```

One process, one window and no server. A helper runs only while Sparkle installs an update. The app
is not sandboxed and needs no special permissions.

| Folder | Holds |
|---|---|
| `Probe/` | Running and parsing `lsregister`, system lookups, resolving apps, changing defaults |
| `State/` | `AppStore`: entries, filters, search, selection, refresh, default changes |
| `Model/` | `HandlerEntry`, `AppRef`, `Category`, the browse filters, `BannerState` |
| `Persistence/` | `Snapshot`, its codec and `SnapshotStore` |
| `Update/` | `AppUpdater`, which owns Sparkle |
| `Export/` | `CSVExporter` (pure formatting) and `ExportScope` |
| `Views/` | The three-pane window, banners, and the export and About panels |

## Scanning

1. `LaunchServicesProbe` runs `lsregister -dump`
   ([0001](decisions/0001-enumerate-with-lsregister.md)).
2. `LSDumpParser` splits the dump into stanzas. Dot-prefixed `tags` in a `type` stanza and
   dot-prefixed `bindings` in a `claim` stanza are extensions; `bindings` ending in a colon are URL
   schemes. Wildcards and backup-file patterns in claims (`.*`, `.xs_`, `.ht~`) and indented fields
   are ignored, and duplicates are dropped.
3. Each extension is resolved through its canonical content type
   ([0002](decisions/0002-resolve-extensions-by-canonical-type.md)), and each scheme through
   `NSWorkspace` ([0003](decisions/0003-read-schemes-the-way-writes-are-verified.md)).
4. The default app is removed from the list of alternatives, by bundle id.

Entries are identified as `ext:.pdf` or `url:mailto`. Categories come from content type conformance,
narrowest first: RTF is also text, so documents are checked before text.

## Startup and refresh

`AppStore.start()` shows the cached scan, if there is one, then runs a live scan. The cache is
decoded off the main actor.

- **A successful scan** replaces the rows, repairs a selection or app filter that no longer exists,
  and saves the cache before returning. The save is synchronous so a reader straight after a refresh
  sees the new file.
- **A failed scan** keeps the rows on screen and says why it failed.
- A refresh and a default change never overlap: the second request is ignored.

The Apps sidebar lists only default apps that still exist. Its counts ignore the search box.

## Changing a default

1. The store takes the current row, not the view's copy, which may be older than the last scan.
2. `SystemDefaultsWriter` checks the target, then asks `NSWorkspace`. macOS shows its own
   confirmation, which can stay open indefinitely; the rest of the window stays usable.
3. The result is read back and mapped to applied, declined, refused or failed
   ([0004](decisions/0004-report-a-change-only-after-reading-it-back.md)).
4. Only an applied change updates rows: the changed one and every extension sharing its type
   ([0005](decisions/0005-extensions-sharing-a-type-move-together.md)). The cache is saved if any
   row differs.

## Stored data

- `~/Library/Application Support/OpensWith/cache/latest.json`: the last successful scan
  ([0006](decisions/0006-version-the-cached-scan.md)). `baselines/` beside it is reserved and unused.
- `UserDefaults`: Sparkle's settings (its `SU…` keys: last check, skipped version, automatic
  install). 1.0.x left two keys of its own, which are no longer read.
- Sparkle's cache folder: an update while it is downloaded and installed.

## Export

`CSVExporter` turns entries into bytes; `ExportPanel` picks the file and writes it atomically. The
visible scope reuses the table's own filter and search. Rows are sorted by name whatever the table's
order, so two exports of the same data are identical. Missing values are empty cells
([0007](decisions/0007-defuse-formulas-in-csv.md)).

## Updates

`AppUpdater` starts Sparkle, which reads the feed attached to the latest GitHub release once a day and
on "Check for Updates…", and installs a newer version when the user agrees
([0010](decisions/0010-install-updates-with-sparkle.md)). `Info.plist` holds the feed address and the
public half of the update key. Without them, as under `swift run`, Sparkle is not started and the menu
item is disabled. To test against another feed, set the `SUFeedURL` user default for the app.

## Build and packaging

`scripts/make-app.sh` makes a release build for the current architecture, recreates `dist/`,
assembles the bundle from `Distribution/`, embeds Sparkle
([0011](decisions/0011-sparkle-is-the-only-dependency.md)), signs from the inside out and zips it with
`ditto`, which keeps the framework's symlinks. It signs ad hoc, or with the Developer ID named in
`OPENSWITH_SIGN_IDENTITY`. Public downloads are then notarized
([0009](decisions/0009-sign-and-notarize-public-releases.md)) and are Apple silicon only.
`scripts/make-appcast.sh` builds the signed feed from the notarized zip.
