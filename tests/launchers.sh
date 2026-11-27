#!/bin/sh
# Exercise Linux and macOS routing without opening the user's actual browser.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT HUP INT TERM
mkdir "$temp/bin"
cat > "$temp/bin/xdg-open" <<'SH'
#!/bin/sh
printf '%s\n' "$1" > "$YS4_TEST_CAPTURE"
SH
cp "$temp/bin/xdg-open" "$temp/bin/open"
cat > "$temp/bin/uname" <<'SH'
#!/bin/sh
printf '%s\n' "$YS4_TEST_OS"
SH
chmod +x "$temp/bin/xdg-open" "$temp/bin/open" "$temp/bin/uname"
export PATH="$temp/bin:$PATH" YS4_TEST_CAPTURE="$temp/capture"
export YS4_TEST_OS=Linux
printf '1\n' | sh "$root/start.sh" >/dev/null
case "$(cat "$temp/capture")" in file://*index.html\#text) ;; *) exit 1;; esac
printf 'bad\n\n' | sh "$root/start.sh" >/dev/null
case "$(cat "$temp/capture")" in file://*index.html\#dub) ;; *) exit 1;; esac
export YS4_TEST_OS=Darwin
printf '2\n' | sh "$root/start.command" >/dev/null
case "$(cat "$temp/capture")" in file://*index.html\#dub) ;; *) exit 1;; esac
printf 'PASS Linux and macOS launcher routing, input validation, and default choice\n'
