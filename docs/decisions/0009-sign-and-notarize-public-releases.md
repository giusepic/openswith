# 0009. Sign and notarize public releases; local builds are ad-hoc signed

**Status:** Accepted · **Date:** 2026-10-07

## Context

macOS blocks a downloaded app that isn't signed with a Developer ID and notarized by Apple.
Contributors have neither the certificate nor a reason to need it.

## Decision

`scripts/make-app.sh` signs ad hoc by default, so anyone can build a working app. A public download
is signed with a Developer ID certificate, the hardened runtime and a secure timestamp (the script
does this when `OPENSWITH_SIGN_IDENTITY` names the certificate), then notarized, and stapled so it
also opens offline. The zip is made again after stapling. Credentials stay in the
maintainer's keychain, never in this repository.

## Consequences

- Downloads open normally, with no Gatekeeper workaround.
- The zip the script produces must not be published: the app in it is not notarized.
- Running the script again deletes `dist/`, signed app included.
- A download supports only the architecture it was built on. Releases so far are Apple silicon only.

## Alternatives rejected

- **Publishing ad-hoc signed builds:** every user would have to override Gatekeeper.
- **Requiring a certificate to build:** contributors could not package the app.
