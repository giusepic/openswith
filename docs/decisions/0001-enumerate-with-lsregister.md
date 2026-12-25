# 0001. Enumerate with `lsregister -dump`, and fail loudly

**Status:** Accepted · **Date:** 2026-10-07

## Context

The app lists every registered extension and URL scheme. The system lookups it uses answer questions
about one known type or scheme; they don't list them all. `lsregister`, a tool inside the
CoreServices framework, can dump the whole Launch Services database as text.

## Decision

`LaunchServicesProbe` runs `lsregister -dump` and `LSDumpParser` takes only the names from it:
extensions and schemes. Extensions come from both declared types and app claims, because many apps
claim an extension without declaring a type for it. Which app opens each one is always asked of the system, never read from the
dump. A failed process, or a dump with nothing recognisable in it, is reported as a failed scan.

## Consequences

- The dump's format is undocumented and a macOS release can change it. The parser is pure and tested
  against a fixture; `ProbeSmokeTests` check it against the live system.
- A format change that breaks parsing outright shows as a failure, not as an empty list.
- A failed scan leaves the rows on screen and the cache alone.
- A full scan takes seconds, so the last one is cached
  ([0006](0006-version-the-cached-scan.md)).

## Alternatives rejected

- **Reading default apps from the dump too:** several apps declare their own variant of a common
  type, so the dump alone gives wrong answers
  ([0002](0002-resolve-extensions-by-canonical-type.md)).
- **Showing whatever was found when a scan fails:** a partial list looks complete.
