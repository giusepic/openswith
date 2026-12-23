# OpensWith: working rules

A native macOS app that shows which app opens each registered file extension and URL scheme, and
changes those defaults. Swift Package Manager executable, macOS 13+, SwiftUI with AppKit and
CoreServices. No third-party dependencies and no Xcode project.

## Setup and checks

```bash
nvm use                 # Node pinned in .nvmrc; used only by the verify runner
swift run OpensWith     # run from source
npm run verify          # fast layers: Swift tests except the live scan, the runner's own tests
npm run verify:full     # fast + the live Launch Services scan tests + a release build
./scripts/make-app.sh   # dist/OpensWith.app and .zip, ad-hoc signed (see Versions and releases)
```

- There is nothing to `npm install`: `package.json` only holds the verify layers.
- Command Line Tools are enough to build and run. The tests need full Xcode (XCTest).
- `verify` and `verify:full` are the commands that prove a change: each fails on a failing layer, a
  missing command, or a layer that ran zero tests or skipped one. `verify:full` builds but never
  packages.
- One test class: `swift test --filter <TestClass>`.
- **Never pipe a test or verify run through `tail` or `head`.** It can hang for minutes and look like
  a wedged suite. Run it bare, or filter it with `grep` after `set -o pipefail`:
  `set -o pipefail; npm run verify:full | grep -E "^(✓|✗|verify )"`.
- `scripts/verify.mjs` is shared byte for byte with sibling repos. Don't change it here alone.
- Visual changes also need a look at the running app, above all widening a filter or search and the
  state while a system confirmation is open.

## Layout

- `Sources/OpensWith/`: `Probe/` (reading and writing defaults), `State/` (the store), `Model/`,
  `Persistence/` (the cached scan), `Update/` (release check), `Export/` (CSV), `Views/`.
- `Tests/OpensWithTests/`: XCTest, with fixtures in `Fixtures/`.
- `Distribution/`: `Info.plist` and the icon set. `scripts/make-app.sh` assembles the app.
- `images/`: README art.
- `docs/`: `ARCHITECTURE.md` describes the system as built; `decisions/` holds the reasons.

## Decisions

The reasons behind the shape of the code live in `docs/decisions/` (index: its `README.md`). Read
the record before changing its area, and never undo one without writing a record that supersedes it.
Cite records in code as `(ADR NNNN)`. In one line each:

- 0001 enumerate with `lsregister -dump`, fail loudly · 0002 resolve extensions by canonical type
- 0003 read schemes the way writes are verified · 0004 report a change only after reading it back
- 0005 extensions sharing a type move together · 0006 the cached scan is a versioned format
- 0007 CSV cells are defused against formulas · 0008 update checks are the only network use
- 0009 public releases are signed and notarized

**New decision** (a choice a contributor could undo without knowing why): write the next ADR in the
same branch and add it to the index and to this list. ADRs are public: no names, no employer, no
internal references.

## Rules

- **Tests never change real system defaults.** Stub `DefaultsWriting` or `WorkspaceWriting`, and
  inject re-resolution and a temporary snapshot directory.
- **Tests never depend on live GitHub responses.** Inject the fetcher, the version and an isolated
  `UserDefaults`.
- `ProbeSmokeTests` and `LookupSmokeTests` query the Mac they run on. They assert shapes, never that
  a particular app is the default.
- **No network access beyond the release check** (ADR 0008). If a change would add a connection,
  stop and flag it.
- **App names, bundle ids and schemes are untrusted input:** any installed app can choose them
  (ADR 0007).
- **A change to the stored snapshot's keys or enum raw values is a format change:** bump the schema
  version and review the fixture (ADR 0006).
- Keep logic out of views, in small types with injectable dependencies.
- **`HandlersTableView`'s `.id` must not include the search text.** It tracks the sidebar filter,
  whether a search is active and whether any rows are visible. That keeps widening a filter fast and
  avoids AppKit's reentrant row-height warning.

## Versions and releases

- The version lives in three places that must agree: `CFBundleShortVersionString` and
  `CFBundleVersion` in `Distribution/Info.plist`, and the README badge. The release tag is the same
  number with a `v`.
- **Tags are plain numbers** (`v1.2.3`). The update checker ignores a tag with a prerelease or build
  suffix, so users would never hear about it.
- Docs-only, test-only and tooling changes get no version bump and no release.
- `make-app.sh` builds for the current architecture and **deletes `dist/` first**, including a signed
  and notarized app. Copy that aside before running it.
- Public downloads are Developer ID signed, notarized and stapled (ADR 0009). The script's own
  output is not.
