# Architecture decision records

Why OpensWith is built the way it is. One file per decision that still constrains the code: what was
chosen, what was rejected, and what breaks if it is undone. Before changing an area, read its
records; before undoing one, write a new record that supersedes it.

## Conventions

- One decision per file: `NNNN-kebab-title.md`, numbered in order and never renumbered.
- Sections: **Status** (`Accepted`, `Superseded by NNNN` or `Deprecated`) and **Date**, then
  **Context**, **Decision**, **Consequences** (including what breaks if it is undone),
  **Alternatives rejected**.
- Records are kept true: when a decision changes, mark the old one superseded and write a new one;
  when a detail is wrong, fix it.
- Code and docs cite records by number, e.g. `(ADR 0002)`.

Records 0001–0009 were written down later, from the code. They carry the date of the first public
release, which already contained them.

## Index

| # | Decision | Status |
|---|---|---|
| [0001](0001-enumerate-with-lsregister.md) | Enumerate with `lsregister -dump`, and fail loudly | Accepted |
| [0002](0002-resolve-extensions-by-canonical-type.md) | Resolve extensions by their canonical content type | Accepted |
| [0003](0003-read-schemes-the-way-writes-are-verified.md) | Read URL schemes with the API that verifies writes | Accepted |
| [0004](0004-report-a-change-only-after-reading-it-back.md) | Report a change only after reading it back | Accepted |
| [0005](0005-extensions-sharing-a-type-move-together.md) | Treat extensions that share a type as moving together | Accepted |
| [0006](0006-version-the-cached-scan.md) | Store the cached scan in a versioned format | Accepted |
| [0007](0007-defuse-formulas-in-csv.md) | Defuse spreadsheet formulas in every CSV cell | Accepted |
| [0008](0008-update-checks-are-the-only-network-use.md) | Make update checks the only network use, and keep them quiet | Superseded by 0010 |
| [0009](0009-sign-and-notarize-public-releases.md) | Sign and notarize public releases; local builds are ad-hoc signed | Accepted |
| [0010](0010-install-updates-with-sparkle.md) | Install updates with Sparkle | Accepted |
| [0011](0011-sparkle-is-the-only-dependency.md) | Sparkle is the only third-party dependency | Accepted |
