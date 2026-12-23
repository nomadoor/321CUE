#!/bin/bash
# Uses 321CUE.app as a person would, on a Mac with nothing of 321CUE's on it (GitHub's): opens it,
# makes a voice, quits while one is made, writes and quits, opens it again. Pictures in target/mac/shown.
set -u
cd "$(dirname "$0")/../.."
app=$PWD/target/mac/321CUE.app
shown=$PWD/target/mac/shown
mkdir -p "$shown"
url=http://127.0.0.1:3210
bad=0
ok() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: $2, not $3"; bad=1; fi; }
api() { curl -s -m 30 -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$url$2"; }
state() { api GET /api/state | python3 -c "import json,sys; s=json.load(sys.stdin); print($1)" 2>/dev/null; }
shot() { screencapture -x "$shown/$1.png"; }
up() { pgrep -xq 321cue && echo up || echo gone; }
until_is() { for _ in $(seq "$1"); do [ "$($2)" = "$3" ] && return; sleep 1; done; }
answers() { curl -s -m 2 -o /dev/null "$url/" && echo yes || echo no; }
quit() { osascript -e 'tell application id "com.nomadoor.321cue" to quit' 2>&1; }

open "$app"; until_is 60 answers yes; sleep 5
ok "it opens" "$(answers)" yes
shot 1-opened
osascript -e 'tell application "System Events" to tell process "321cue" to get {name, position, size} of windows' -e 'tell application "System Events" to tell process "321cue" to get name of menu bar items of menu bar 1' 2>&1
ls -R ~/321CUE | head -20

api PATCH /api/settings '{"takes":1}'
api POST /api/generate '{}'; echo
sleep 3; quit; sleep 3; shot 2-asked-while-making
osascript -e 'tell application "System Events" to key code 53' 2>&1; sleep 2
ok "escape keeps it going" "$(up)" up
for _ in $(seq 100); do
  now=$(state '(s["lines_waiting"], s["lines_generating"], (s["health"] or {}).get("detail"))'); echo "$now"
  case "$now" in "(0, 0,"*) break;; esac; sleep 6
done
shot 3-made
tail -20 ~/.local/share/321cue/speech.log
find ~/321CUE -name '*.wav' -o -name '*.flac' | head -20

osascript -e 'tell application "System Events" to tell process "321cue" to set position of window 1 to {60, 80}' 2>&1; sleep 1
quit; until_is 15 up gone
ok "it ends" "$(up)" gone
ok "the engine ends with it" "$(pgrep -fq 'speech.* worker' && echo up || echo gone)" gone
cat ~/.local/share/321cue/settings.json; defaults read com.nomadoor.321cue
open "$app"; until_is 30 answers yes; sleep 4; shot 4-again
osascript -e 'tell application "System Events" to tell process "321cue" to get position of window 1' 2>&1
quit; until_is 15 up gone
log show --last 15m --predicate 'process == "321cue" AND messageType >= 16' --style compact 2>/dev/null | tail -30
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i 321
exit $bad
