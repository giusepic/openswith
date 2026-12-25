# 0010. Install updates with Sparkle

**Status:** Accepted · **Date:** 2026-12-25

Supersedes [0008](0008-update-checks-are-the-only-network-use.md).

## Context

The app could say that a new version existed, but installing it meant downloading a zip and replacing
the app by hand. Replacing a signed app safely (verifying the download, swapping it, relaunching) is
work that Sparkle already does.

## Decision

- Sparkle checks once a day and on "Check for Updates…", shows the release notes, and asks before
  installing unless the user opts in to automatic installs. No system profile is sent.
- The app's network requests stay two, both to GitHub: the update feed and the download.
- The feed, `appcast.xml`, is attached to each GitHub release and read from
  `releases/latest/download/`. `scripts/make-appcast.sh` builds it.
- Updates are accepted only if signed with the update key, held in the maintainer's keychain.
- Sparkle is not started without a bundle identifier, feed address and public key, as under
  `swift run`.

## Consequences

- A release without `appcast.xml` breaks update checks until the file is added.
- Release tags stay plain numbers: 1.0.x copies still find releases with their own check, which
  ignores a suffix. They need one last manual download.
- Losing the update key is recoverable only through the Developer ID signature, so never change the
  update key and the Developer ID in the same release.
- A new connection still has to supersede this record and update the README.

## Alternatives rejected

- **Installing silently by default:** it replaces the app without asking.
- **Keeping our own banner and driving Sparkle from it:** we would have to build and maintain
  Sparkle's interface ourselves.
- **Hosting the feed on GitHub Pages, or as a file on `main`:** each release would need another change
  to the repository.
- **Requiring a signed feed:** the download is already verified, and it makes recovering from a lost
  key harder.
