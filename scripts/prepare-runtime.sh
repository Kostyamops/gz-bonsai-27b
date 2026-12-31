#!/bin/sh
set -eu

VERSION="prism-b12397-30256a2"
ARCHIVE="llama-${VERSION}-bin-macos-arm64.tar.gz"
EXPECTED_SHA="2b4613fbbaf8d847e8ef7188098de23279ab6df413d6eeda997accf64d10c870"
URL="https://github.com/PrismML-Eng/llama.cpp/releases/download/${VERSION}/${ARCHIVE}"
SIGNING_IDENTITY="${BONSAI_SIGNING_IDENTITY:--}"
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PROJECT_DIR=$(dirname "$SCRIPT_DIR")
TARGET="$PROJECT_DIR/src-tauri/runtime/$VERSION"
TEMP_DIR=$(mktemp -d /tmp/gz-bonsai-runtime.XXXXXX)
trap 'rm -rf "$TEMP_DIR"' EXIT HUP INT TERM

if [ -e "$TARGET" ]; then
  echo "Refusing to overwrite existing runtime: $TARGET" >&2
  exit 1
fi

if [ -n "${BONSAI_RUNTIME_ARCHIVE:-}" ]; then
  cp "$BONSAI_RUNTIME_ARCHIVE" "$TEMP_DIR/$ARCHIVE"
else
  curl --fail --location --proto "=https" --tlsv1.2 "$URL" --output "$TEMP_DIR/$ARCHIVE"
fi
echo "$EXPECTED_SHA  $TEMP_DIR/$ARCHIVE" | shasum -a 256 -c -
tar -xzf "$TEMP_DIR/$ARCHIVE" -C "$TEMP_DIR"
SOURCE="$TEMP_DIR/llama-$VERSION"
mkdir -p "$TARGET"
cp -a "$SOURCE/llama-server" "$SOURCE"/lib*.dylib "$SOURCE/LICENSE" "$TARGET/"

sign_runtime_file() {
  if [ "$SIGNING_IDENTITY" = "-" ]; then
    codesign --force --sign - "$1"
  else
    codesign --force --options runtime --timestamp --sign "$SIGNING_IDENTITY" "$1"
  fi
}

for file in "$TARGET"/*.dylib; do
  if [ -f "$file" ] && [ ! -L "$file" ]; then
    sign_runtime_file "$file"
  fi
done
sign_runtime_file "$TARGET/llama-server"

find "$TARGET" -maxdepth 1 -type f -print0 | while IFS= read -r -d '' file; do
  if file "$file" | grep -q 'Mach-O'; then
    codesign --verify --strict "$file"
  fi
done

echo "Prepared signed runtime in $TARGET"
