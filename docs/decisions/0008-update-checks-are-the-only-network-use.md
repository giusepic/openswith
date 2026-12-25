# 0008. Make update checks the only network use, and keep them quiet

**Status:** Superseded by [0010](0010-install-updates-with-sparkle.md) · **Date:** 2026-10-07

## Context

The app is downloaded by hand, so users need a way to learn about new versions. Everything else it
does is local, and the README promises that its only network requests are release checks.

## Decision

- The app makes one kind of request: an unauthenticated GET for this repository's latest GitHub
  release. It sends no information about the user or their defaults.
- **At launch**, at most once every 24 hours, it shows a newer release or nothing. Failures are
  silent, and a dismissed release stays dismissed.
- **From the menu**, it always checks and always reports the result.
- It opens the release page in the browser. It downloads and installs nothing.

## Consequences

- An offline or rate-limited user is never interrupted. A broken check is equally silent at launch;
  only the menu shows it.
- Tags must be plain dotted numbers. Anything else is ignored rather than guessed at.
- A feature that adds a connection, an automatic updater included, has to supersede this record and
  update the README.

## Alternatives rejected

- **Showing errors from the launch check:** the user can't act on them.
- **Comparing versions as text:** `0.10.0` sorts before `0.9.0`, so updates would stop being
  announced.
