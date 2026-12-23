# 0009. Sign and notarize public releases; local builds are ad-hoc signed

**Status:** Accepted · **Date:** 2026-10-07

## Context

macOS blocks a downloaded app that isn't signed with a Developer ID and notarized by Apple.
Contributors have neither the certificate nor a reason to need it.

## Decision

`scripts/make-app.sh` signs ad hoc, so anyone can build a working app. A public download is then
signed with a Developer ID certificate, the hardened runtime and a secure timestamp, notarized, and
stapled so it also opens offline. The zip is made again after stapling. Credentials stay in the
maintainer's keychain, never in this repository.

## Consequences

- Downloads open normally, with no Gatekeeper workaround.
- The zip the script produces must not be published: it holds the ad-hoc signed app.
- Running the script again deletes `dist/`, signed app included.
- A download supports only the architecture it was built on. Releases so far are Apple silicon only.

## Alternatives rejected

- **Publishing ad-hoc signed builds:** every user would have to override Gatekeeper.
- **Requiring a certificate to build:** contributors could not package the app.
