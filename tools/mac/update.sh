#!/bin/bash
# An older 321CUE in Applications is brought up to the latest release by its own button, on GitHub's Mac.
# After try.sh: it uses the hand made there, and the app in target/mac is made anew as version 0.0.9.
set -uo pipefail
cd "$(dirname "$0")/../.."
shown=$PWD/target/mac/shown
hand=$PWD/target/mac/hand
app=/Applications/321CUE.app
url=http://127.0.0.1:3210
bad=0
ok() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: $2, not $3"; bad=1; fi; }
answers() { curl -s -m 2 -o /dev/null "$url/" && echo yes || echo no; }
version() { defaults read "$app/Contents/Info" CFBundleShortVersionString; }

perl -0pi -e 's/(name = "cue321"\nversion = ")[^"]*/${1}0.0.9/' Cargo.toml Cargo.lock
tools/mac/app.sh | tail -1 || exit 1
latest=$(curl -sIL -o /dev/null -w '%{url_effective}' https://github.com/nomadoor/321CUE/releases/latest | sed -n 's|.*/tag/v||p')
echo "the latest is $latest"; csrutil status
ditto target/mac/321CUE.app "$app"
ditto -c -k --keepParent target/mac/321CUE.app "$shown/321CUE-0.0.9.zip"
open "$app"; for _ in $(seq 60); do [ "$(answers)" = yes ] && break; sleep 1; done
curl -s -X PATCH -H 'Content-Type: application/json' -d '{"guide":false}' "$url/api/settings" > /dev/null
osascript -e 'tell application "System Events" to tell process "321cue" to set size of window 1 to {980, 640}' -e 'tell application "System Events" to tell process "321cue" to set position of window 1 to {10, 40}'
sleep 5; screencapture -x "$shown/u1-newer.png"
ok "it is the old one" "$(version)" 0.0.9
was=$(pgrep -x 321cue)
# アップデート stands just above 設定, at the foot of the sidebar.
"$hand" click 80 "${UPDATE_Y:-617}"; sleep 2; screencapture -x "$shown/u2-asked.png"
osascript -e 'tell application "System Events" to key code 36'
for k in $(seq 90); do now=$(pgrep -x 321cue); [ $((k % 3)) = 1 ] && [ "$k" -lt 12 ] && screencapture -x "$shown/u3-$k.png"; [ -n "$now" ] && [ "$now" != "$was" ] && break; sleep 1; done
for _ in $(seq 30); do [ "$(answers)" = yes ] && break; sleep 1; done; sleep 4
screencapture -x "$shown/u4-opened.png"
ok "it is the latest" "$(version)" "$latest"
ok "another one is running" "$([ -n "$(pgrep -x 321cue)" ] && [ "$(pgrep -x 321cue)" != "$was" ] && echo yes || echo no)" yes
ok "it answers" "$(answers)" yes
ok "the app is whole" "$(codesign --verify --strict "$app" 2>&1)" ""
ok "it is not held as downloaded" "$(xattr -p com.apple.quarantine "$app" 2>/dev/null)" ""
sleep 3; ls -la /Applications | grep -i 321
osascript -e 'tell application id "com.nomadoor.321cue" to quit'
exit $bad
