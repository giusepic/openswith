# 0007. Defuse spreadsheet formulas in every CSV cell

**Status:** Accepted · **Date:** 2026-10-07

## Context

The export contains text chosen by other software: any installed app picks its own name and schemes.
Spreadsheets run a cell that starts with `=`, `+`, `-` or `@` as a formula, even when the CSV quotes
it. An app named `=HYPERLINK(...)` would become a live formula in the exported file.

## Decision

Any cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe,
the spreadsheet convention for plain text. This applies to every column, and happens before the
normal CSV quoting. The file is UTF-8 with a byte order mark and CRLF line endings.

## Consequences

- A new column is protected without anyone having to remember it.
- Other programs reading the file see the apostrophe. No legitimate extension, scheme, type, bundle
  id or path starts with one of these characters; an app name could.
- Without the byte order mark, Excel misreads app names that aren't plain ASCII.

## Alternatives rejected

- **Quoting alone:** it controls how a file is split into cells, not how a cell is interpreted.
- **Protecting only the app name and scheme columns:** the next column added would reopen the hole.
