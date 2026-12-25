# 0011. Sparkle is the only third-party dependency

**Status:** Accepted · **Date:** 2026-12-25

## Context

The app had no third-party code. Installing updates ([0010](0010-install-updates-with-sparkle.md))
needs Sparkle, which runs with the power to replace the app.

## Decision

- Sparkle is the only third-party dependency, pinned to an exact version and recorded in
  `Package.resolved`.
- It comes in through SwiftPM, so `swift build` still works on its own and no binary is in git.
- `make-app.sh` embeds the framework, removes its XPC services (only sandboxed apps use them), ships
  its licence and signs it from the inside out.

## Consequences

- A new version of Sparkle arrives only when someone changes the pin, so security releases have to be
  watched for.
- The first build needs the network to fetch it.
- Signing with `codesign --deep`, or copying the framework without its symlinks, produces an app that
  cannot update or open.

## Alternatives rejected

- **Copying the framework into the repository:** a binary in git, updated by hand.
- **A version range:** code that can replace the app would change without anyone deciding it.
- **Writing our own installer:** verifying and swapping a running app is easy to get wrong.
