# 0002. Resolve extensions by their canonical content type

**Status:** Accepted · **Date:** 2026-10-07

## Context

macOS stores defaults per content type (UTI), not per extension. Several apps can declare a private
type for the same extension, such as their own `.pdf` or `.html`. Asking Launch Services about one
of those returns the wrong default app.

## Decision

An extension's type is always `UTType(filenameExtension:)`, the system's own answer, and never a
type found in the `lsregister` dump. An extension with no canonical type is shown as "Not assigned",
with no alternatives. The full scan and the single-row refresh after a change share the same code.

## Consequences

- The app shown is the one macOS uses.
- Some extensions that an app claims privately appear as "Not assigned".
- Using types from the dump instead would bring back wrong defaults for common extensions.
  `ProbeSmokeTests.test_pdfResolvesToCanonicalUTI` guards this.

## Alternatives rejected

- **The first type in the dump that lists the extension:** the order is arbitrary, so the answer is
  too.
