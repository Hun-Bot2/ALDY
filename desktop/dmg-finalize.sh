#!/bin/sh
# Remove the volume icon file Tauri's DMG bundler adds (.VolumeIcon.icns shows up when Finder shows hidden files).
# The window layout (.DS_Store) and the app are kept. Stops if the app's ad-hoc signature does not verify: a broken
# signature makes macOS report the app as damaged instead of offering "Open Anyway". Usage: desktop/dmg-finalize.sh [dmg]
set -eu
dmg="${1:-$(ls -t "$(dirname "$0")"/src-tauri/target/release/bundle/dmg/ALDY_*_aarch64.dmg | head -1)}"
[ -f "$dmg" ] || { echo "missing dmg: $dmg" >&2; exit 1; }
work="$(mktemp -d)"; trap 'hdiutil detach "$work/mnt" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
hdiutil convert "$dmg" -format UDRW -o "$work/rw.dmg" >/dev/null
mkdir "$work/mnt"; hdiutil attach -nobrowse -noautoopen -mountpoint "$work/mnt" "$work/rw.dmg" >/dev/null
codesign --verify --deep --strict "$work/mnt/ALDY.app" || { echo "ALDY.app signature does not verify" >&2; exit 1; }
rm -f "$work/mnt/.VolumeIcon.icns"
SetFile -a c "$work/mnt" 2>/dev/null || xattr -d com.apple.FinderInfo "$work/mnt" 2>/dev/null || true
hdiutil detach "$work/mnt" >/dev/null
rm -f "$dmg"; hdiutil convert "$work/rw.dmg" -format UDZO -imagekey zlib-level=9 -o "$dmg" >/dev/null
hdiutil verify "$dmg" >/dev/null && echo "$dmg"
