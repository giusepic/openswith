# 0003. Read URL schemes with the API that verifies writes

**Status:** Accepted · **Date:** 2026-10-07

## Context

The table shows a scheme's default app, and a change is confirmed by reading the default back
([0004](0004-report-a-change-only-after-reading-it-back.md)). These once used different APIs. The
table's, `LSCopyDefaultApplicationURLForURL` with the viewer role, found nothing for about 60 of 200
schemes that do have a handler, `tel:` and `facetime:` among them. A change could then report success
while its row still said "Not assigned", and the cache stored the contradiction.

## Decision

Both use `NSWorkspace.urlForApplication(toOpen:)`. Alternatives come from
`NSWorkspace.urlsForApplications(toOpen:)`.

## Consequences

- The row and the change message always name the same app.
- Replacing one side means replacing both.
  `LookupSmokeTests.test_schemeReadPathAgreesWithWriteVerification` fails if they drift apart.

## Alternatives rejected

- **The Launch Services call with the viewer role:** it misses valid handlers.
