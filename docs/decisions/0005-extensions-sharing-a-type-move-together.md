# 0005. Treat extensions that share a type as moving together

**Status:** Accepted · **Date:** 2026-10-07

## Context

Because macOS stores defaults per content type, `.jpg` and `.jpeg` are one setting. Changing either
changes both, which someone looking at two separate rows would not expect.

## Decision

Before a change, the detail pane names the other extensions that will move. After an applied change,
every row sharing the type is resolved again. URL schemes are separate settings and change one at a
time.

## Consequences

- Nobody changes a second extension without being told.
- The system has no lookup from a type to its extensions, so siblings are found among the scanned
  rows.
- Updating only the clicked row would leave its siblings, and the cache, showing the old app.

## Alternatives rejected

- **A full rescan after each change:** it takes seconds to refresh a handful of rows.
