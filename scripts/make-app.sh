#!/usr/bin/env bash
# Build a distributable OpensWith.app bundle from a release build.
#
# Output: dist/OpensWith.app and dist/OpensWith.zip
# Requirements: Swift toolchain (Command Line Tools or Xcode). No Xcode-specific
# tooling — just `swift build`, `ditto` and `codesign`.
#
# The app is signed ad hoc unless OPENSWITH_SIGN_IDENTITY holds the hash of a
# Developer ID certificate. Neither build is notarized (ADR 0009).

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

APP_NAME="OpensWith"
BUNDLE_DIR="dist/${APP_NAME}.app"
ZIP_PATH="dist/${APP_NAME}.zip"
INFO_PLIST_SOURCE="Distribution/Info.plist"
ICONSET_SOURCE="Distribution/AppIcon.iconset"

echo "==> Building release binary"
swift build -c release

BUILD_DIR="$(swift build -c release --show-bin-path)"
BINARY_PATH="${BUILD_DIR}/${APP_NAME}"
SPARKLE_FRAMEWORK="${BUILD_DIR}/Sparkle.framework"
SPARKLE_LICENSE=".build/artifacts/sparkle/Sparkle/LICENSE"
if [[ ! -f "$BINARY_PATH" ]]; then
    echo "ERROR: expected binary at $BINARY_PATH but it doesn't exist" >&2
    exit 1
fi

echo "==> Assembling ${BUNDLE_DIR}"
rm -rf "dist"
mkdir -p "${BUNDLE_DIR}/Contents/MacOS"
mkdir -p "${BUNDLE_DIR}/Contents/Resources"

cp "$BINARY_PATH" "${BUNDLE_DIR}/Contents/MacOS/${APP_NAME}"
cp "$INFO_PLIST_SOURCE" "${BUNDLE_DIR}/Contents/Info.plist"

echo "==> Building AppIcon.icns"
if [[ ! -d "$ICONSET_SOURCE" ]]; then
    echo "ERROR: missing iconset at $ICONSET_SOURCE" >&2
    exit 1
fi
iconutil --convert icns "$ICONSET_SOURCE" --output "${BUNDLE_DIR}/Contents/Resources/AppIcon.icns"

echo "==> Embedding Sparkle"
FRAMEWORK="${BUNDLE_DIR}/Contents/Frameworks/Sparkle.framework"
mkdir -p "${BUNDLE_DIR}/Contents/Frameworks"
# ditto keeps the framework's symlinks, without which it can't be loaded or signed.
ditto "$SPARKLE_FRAMEWORK" "$FRAMEWORK"
# Only sandboxed apps need the XPC services (ADR 0011).
rm -rf "${FRAMEWORK}/Versions/B/XPCServices" "${FRAMEWORK}/XPCServices"
cp "$SPARKLE_LICENSE" "${BUNDLE_DIR}/Contents/Resources/Sparkle-LICENSE.txt"

if [[ -n "${OPENSWITH_SIGN_IDENTITY:-}" ]]; then
    SIGN_OPTIONS=(--force --timestamp --options runtime --sign "$OPENSWITH_SIGN_IDENTITY")
    SIGNATURE="Developer ID (${OPENSWITH_SIGN_IDENTITY}), not notarized"
else
    SIGN_OPTIONS=(--force --sign -)
    SIGNATURE="ad hoc"
fi

# Inside out, and never with --deep, which would sign Sparkle's helpers wrongly.
echo "==> Signing: ${SIGNATURE}"
for target in \
    "${FRAMEWORK}/Versions/B/Autoupdate" \
    "${FRAMEWORK}/Versions/B/Updater.app" \
    "${FRAMEWORK}" \
    "${BUNDLE_DIR}"
do
    codesign "${SIGN_OPTIONS[@]}" "$target"
done
codesign --verify --deep --strict "${BUNDLE_DIR}"

echo "==> Creating ${ZIP_PATH}"
# No extended attributes: ditto would store them as `._` files, which other unzippers write into the
# app and so break its signature.
ditto -c -k --norsrc --noextattr --noqtn --noacl --keepParent "${BUNDLE_DIR}" "${ZIP_PATH}"

# The zip must also survive unzippers that know nothing of Apple's metadata.
UNZIPPED="$(mktemp -d)"
trap 'rm -rf "$UNZIPPED"' EXIT
unzip -q "${ZIP_PATH}" -d "$UNZIPPED"
codesign --verify --deep --strict "${UNZIPPED}/${APP_NAME}.app"

echo
echo "Done."
echo "  App:  ${REPO_ROOT}/${BUNDLE_DIR}"
echo "  Zip:  ${REPO_ROOT}/${ZIP_PATH}"
echo "  Signature: ${SIGNATURE}"
echo
echo "Test locally:  open ${BUNDLE_DIR}"
