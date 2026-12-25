#!/usr/bin/env bash
# Build the update feed that is attached to a GitHub release (ADR 0010).
#
# Usage: scripts/make-appcast.sh <zip> <version> <notes.md> <output.xml>
#
# <zip> is the final, notarized download. The feed is signed with the update key
# in the login keychain (account "openswith"), or with the key file named in
# OPENSWITH_ED_KEY_FILE, which is for tests only. Nothing is written unless the
# feed has the right version, download address and a signature.
# Requirements: Sparkle's tools, which `swift build` fetches.

set -euo pipefail

if [[ $# -ne 4 ]]; then
    echo "usage: $0 <zip> <version> <notes.md> <output.xml>" >&2
    exit 2
fi
ZIP="$1"
VERSION="$2"
NOTES="$3"
OUTPUT="$4"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GENERATE="${REPO_ROOT}/.build/artifacts/sparkle/Sparkle/bin/generate_appcast"
PREFIX="https://github.com/giusepic/openswith/releases/download/v${VERSION}/"

fail() {
    echo "ERROR: $*" >&2
    exit 1
}

[[ -x "$GENERATE" ]] || fail "Sparkle's tools are missing: run 'swift build' first"
[[ -f "$ZIP" ]] || fail "no such zip file: $ZIP"
[[ -f "$NOTES" ]] || fail "no such notes file: $NOTES"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
# The download's name on the release. Notes are picked up by having the same name.
cp "$ZIP" "${WORK}/OpensWith.zip"
cp "$NOTES" "${WORK}/OpensWith.md"

if [[ -n "${OPENSWITH_ED_KEY_FILE:-}" ]]; then
    KEY_OPTIONS=(--ed-key-file "$OPENSWITH_ED_KEY_FILE")
else
    KEY_OPTIONS=(--account openswith)
fi

"$GENERATE" "${KEY_OPTIONS[@]}" \
    --embed-release-notes \
    --maximum-deltas 0 \
    --download-url-prefix "$PREFIX" \
    -o "${WORK}/appcast.xml" \
    "$WORK"

# generate_appcast exits 0 even when it leaves the signature out, so check.
FEED="${WORK}/appcast.xml"
[[ -f "$FEED" ]] || fail "no feed was generated"

# Ask the XML, never the text: the release notes are in the same file and could say anything.
feed_value() {
    xmllint --xpath "string($1)" "$FEED"
}
ITEM="/rss/channel/item"
ENCLOSURE="${ITEM}/enclosure"
[[ "$(feed_value "${ITEM}/*[local-name()='version']")" == "$VERSION" ]] \
    || fail "the zip is not for version ${VERSION}"
[[ "$(feed_value "${ENCLOSURE}/@url")" == "${PREFIX}OpensWith.zip" ]] \
    || fail "the feed does not point at ${PREFIX}OpensWith.zip"
[[ -n "$(feed_value "${ENCLOSURE}/@*[local-name()='edSignature']")" ]] \
    || fail "the feed has no signature: does the key match the app's SUPublicEDKey?"
# Notes that can't be embedded (not UTF-8) become a link the app would fetch separately (ADR 0010).
[[ -z "$(feed_value "${ITEM}/*[local-name()='releaseNotesLink']")" ]] \
    || fail "the notes are not embedded in the feed: save them as UTF-8"

cp "$FEED" "$OUTPUT"
echo "Wrote ${OUTPUT} for version ${VERSION}"
