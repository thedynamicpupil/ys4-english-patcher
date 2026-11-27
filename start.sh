#!/bin/sh
# Offline launcher for Linux and macOS. No installation or downloads.
set -eu
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
printf '\nYs IV: The Dawn of Ys — English patcher\n\n'
printf '  1) English translation only (keep Japanese voices)\n'
printf '  2) English translation + English dub\n\n'
while :; do
  printf 'Choose [1/2, default 2]: '
  IFS= read -r answer || exit 1
  case "$answer" in
    1) mode=text; break ;;
    2|'') mode=dub; break ;;
    *) printf 'Please enter 1 or 2.\n' ;;
  esac
done
printf '\nOpening the offline patcher. Select your CUE and all 32 BIN files.\n'
uri=$(printf '%s' "$base/index.html" | sed 's/%/%25/g; s/ /%20/g; s/#/%23/g; s/?/%3F/g')
case "$(uname -s)" in
  Darwin) open "file://$uri#$mode" ;;
  *) if command -v xdg-open >/dev/null 2>&1; then
       xdg-open "file://$uri#$mode"
     elif command -v gio >/dev/null 2>&1; then
       gio open "file://$uri#$mode"
     else
       printf 'Open this file in your browser: %s\nChoose mode: %s\n' "$base/index.html" "$mode"
     fi ;;
esac
