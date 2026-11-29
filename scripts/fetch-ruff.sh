#!/bin/sh
# Puts the Ruff program that ships inside Huginn.app at src-tauri/binaries/ruff-aarch64-apple-darwin.
#
# Why: Huginn bundles Ruff (a Tauri "sidecar", `bundle.externalBin` in tauri.conf.json), so the
# Problems tab and formatting work on a fresh Mac before the person installs anything. Tauri
# needs the file to exist to build at all (also for `cargo test` and `npm run tauri dev`), and it
# is too big to keep in git, so each checkout fetches it once with `npm run fetch-ruff`.
#
# Where it comes from: Ruff's official GitHub release (github.com/astral-sh/ruff/releases), the
# version pinned below. The download is checked against the SHA-256 written here, so a changed
# or damaged file is refused. To use a Ruff you already have instead, with no download:
#   RUFF_FROM=/path/to/ruff npm run fetch-ruff
#
# Updating Ruff: set RUFF_VERSION and RUFF_SHA256 to the new release's values (the release
# lists `ruff-aarch64-apple-darwin.tar.gz.sha256` next to the archive), run this script, run
# the tests, and say so in the release notes. Steps: docs/RELEASING.md, "The bundled Ruff".
set -eu

RUFF_VERSION="0.17.6"
RUFF_SHA256="72a886253072cd1bb6a5978a33a5a7add848ee315a8b0f1589f164a11c26328d"
ARCHIVE="ruff-aarch64-apple-darwin.tar.gz"

# The file name Tauri expects: <name in externalBin>-<target triple>.
here="$(cd "$(dirname "$0")/.." && pwd)"
target="$here/src-tauri/binaries/ruff-aarch64-apple-darwin"
mkdir -p "$(dirname "$target")"

if [ -n "${RUFF_FROM:-}" ]; then
  cp "$RUFF_FROM" "$target"
  chmod +x "$target"
  echo "Copied $RUFF_FROM to $target ($("$target" --version))"
  exit 0
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
url="https://github.com/astral-sh/ruff/releases/download/$RUFF_VERSION/$ARCHIVE"
echo "Downloading Ruff $RUFF_VERSION from $url"
curl --fail --location --silent --show-error --output "$work/$ARCHIVE" "$url"

actual="$(shasum -a 256 "$work/$ARCHIVE" | cut -d ' ' -f 1)"
if [ "$actual" != "$RUFF_SHA256" ]; then
  echo "The download's SHA-256 is $actual, not the expected $RUFF_SHA256. Refusing it." >&2
  exit 1
fi

tar -xzf "$work/$ARCHIVE" -C "$work"
cp "$work/ruff-aarch64-apple-darwin/ruff" "$target"
chmod +x "$target"
echo "Ruff is at $target ($("$target" --version))"
