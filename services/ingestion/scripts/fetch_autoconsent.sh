#!/usr/bin/env bash
# Fetches the pinned @duckduckgo/autoconsent release, verifies its SHA-512 integrity and extracts
# only what the probe needs into vendor/autoconsent/ (git-ignored; MPL-2.0, used unmodified).
set -euo pipefail

VERSION="18.23.0"
INTEGRITY="sha512-GtUIQG72FQ1Pv6COFvrNOFIUXglkwRwdj+VSpsQj3rlN3PGqqkE6Otf9A4OT41s7dDDr/VqzCpLDIGBslQxthQ=="
DEST="${1:-vendor/autoconsent}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
(cd "$work" && npm pack "@duckduckgo/autoconsent@${VERSION}" --ignore-scripts --silent >/dev/null)

tarball="$(ls "$work"/*.tgz)"
actual="sha512-$(openssl dgst -sha512 -binary "$tarball" | base64 -w0)"
if [ "$actual" != "$INTEGRITY" ]; then
  echo "integrity mismatch for autoconsent ${VERSION}" >&2
  echo "  expected $INTEGRITY" >&2
  echo "  actual   $actual" >&2
  exit 1
fi

tar -xzf "$tarball" -C "$work"
mkdir -p "$DEST"
cp "$work/package/dist/autoconsent.playwright.js" "$work/package/rules/compact-rules.json" \
   "$work/package/LICENSE" "$DEST/"
echo "$VERSION" > "$DEST/VERSION"
echo "autoconsent ${VERSION} ready in ${DEST}"
