# OpensWith: working rules

A native macOS app that shows which app opens each registered file extension and URL scheme, and
changes those defaults. Swift Package Manager executable, macOS 13+, SwiftUI with AppKit and
CoreServices. One third-party dependency, Sparkle (ADR 0011), and no Xcode project.

## Setup and checks

```bash
nvm use                 # Node pinned in .nvmrc; used only by the verify runner
swift run OpensWith     # run from source
npm run verify          # fast layers: Swift tests except the live scan, the script tests
npm run verify:full     # fast + the live Launch Services scan tests + a release build
./scripts/make-app.sh   # dist/OpensWith.app and .zip, ad-hoc signed (see Versions and releases)
./scripts/make-appcast.sh <zip> <version> <notes.md> <output.xml>   # the signed update feed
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
  `Persistence/` (the cached scan), `Update/` (Sparkle), `Export/` (CSV), `Views/`.
- `Tests/OpensWithTests/`: XCTest, with fixtures in `Fixtures/`.
- `Distribution/`: `Info.plist` and the icon set. `scripts/make-app.sh` assembles the app and
  `scripts/make-appcast.sh` builds the update feed.
- `images/`: README art.
- `docs/`: `ARCHITECTURE.md` describes the system as built; `decisions/` holds the reasons.

## Rules

- **Tests never change real system defaults.** Stub `DefaultsWriting` or `WorkspaceWriting`, and
  inject re-resolution and a temporary snapshot directory.
- **Tests never reach GitHub or the update key.** Sparkle stays unstarted in the test runner, and the
  feed script's tests use a throwaway app and key.
- `ProbeSmokeTests` and `LookupSmokeTests` query the Mac they run on. They assert shapes, never that
  a particular app is the default.
- **No network access beyond the update feed and download** (ADR 0010). If a change would add a connection,
  stop and flag it.
- **Never report a default as changed without reading it back** (ADR 0004), and update every
  extension that shares its type (ADR 0005).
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
- **Tags are plain numbers** (`v1.2.3`). 1.0.x copies ignore a tag with a prerelease or build suffix,
  so their users would never hear about it (ADR 0010).
- Docs-only, test-only and tooling changes get no version bump and no release.
- `make-app.sh` builds for the current architecture and **deletes `dist/` first**, including a signed
  and notarized app. Copy that aside before running it.
- Public downloads are Developer ID signed, notarized and stapled (ADR 0009). The script signs with
  a Developer ID only when `OPENSWITH_SIGN_IDENTITY` is set, and never notarizes.
- **Every release carries `appcast.xml`**, made from the notarized zip, or update checks break
  (ADR 0010).
- Never sign with `codesign --deep` (ADR 0011).

## Decisions

Never undo a record in `docs/decisions/` without writing one that supersedes it, and cite records in
code as `(ADR NNNN)`. A choice a contributor could undo without knowing why gets the next ADR in
the same branch, added to the index. ADRs are public: no names, no employer, no internal references.

## Where to look

| Before you change… | Read |
|---|---|
| Scanning, changing a default, the cached scan, export, updates or packaging | `docs/ARCHITECTURE.md` |
| Anything a decision covers | `docs/decisions/README.md`, then that record |
