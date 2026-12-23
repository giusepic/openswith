# 0004. Report a change only after reading it back

**Status:** Accepted · **Date:** 2026-10-07

## Context

macOS asks the user to confirm a new default and answers through a completion callback. That answer
is misleading in two ways. No error means the request finished, not that the default moved. And when
the user chooses to keep the current app, the callback carries a generic Cocoa error, code 256, "The
file couldn't be opened."

## Decision

`SystemDefaultsWriter` maps the callback to one of four outcomes:

| Callback | Read-back | Outcome |
|---|---|---|
| No error | The requested app is the default | Applied |
| No error | Another app is the default | Refused |
| Cocoa error 256 | Not read | Declined, shown as nothing |
| Any other error | Not read | Failed, with the system's description |

Only an applied change touches the rows or the cache. An unusable target is rejected before macOS is
asked, so the app never invents an error that could be mistaken for code 256.

## Consequences

- The app never claims a change that did not happen.
- A real failure that macOS also reports as code 256 looks like a refusal by the user.
- The confirmation can stay open as long as the user likes, so the wait has no timeout. A refresh or
  a second change is ignored meanwhile, because its result could overwrite the first.
- The callback is guarded against firing twice, which would crash the app.

## Alternatives rejected

- **Trusting a callback without an error:** changes that report success and do nothing were observed.
- **Showing error 256:** it tells someone who said no that something broke.
