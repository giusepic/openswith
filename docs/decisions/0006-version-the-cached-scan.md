# 0006. Store the cached scan in a versioned format

**Status:** Accepted · **Date:** 2026-10-07

## Context

A scan takes seconds, so the last one is saved and shown at the next launch. Later features, such as
comparing against a saved baseline, are meant to read the same format, so files may have to outlive
the version of the app that wrote them.

## Decision

The snapshot carries a schema version. Its JSON has explicit keys, string enum values, ISO 8601 dates
and sorted keys. A missing, damaged, empty or unknown-version file counts as no cache, with no
message. Empty scans are never saved, and writes are atomic.

`baselines/` is reserved next to `cache/`, so a routine refresh can never overwrite a scan the user
chose to keep.

## Consequences

- Renaming a stored key or enum value is a format change: bump `currentSchemaVersion` and review the
  fixture. Otherwise older files are misread or silently dropped.
- After a version bump, the first launch starts without a cache.
- Whether an app existed is stored as it was at scan time, not checked again on load.

## Alternatives rejected

- **An unversioned throwaway cache:** simpler, but nothing could safely be built on it.
- **Reporting an unreadable cache:** there is nothing the user could do about it.
