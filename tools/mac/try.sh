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

# A hand for the mouse and the choice of keyboard.
cat > "$shown/../hand.swift" <<'S'
import Carbon
import CoreGraphics
let a = CommandLine.arguments
if a[1] == "click" {
    let p = CGPoint(x: Double(a[2])!, y: Double(a[3])!)
    for t in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
        CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)!.post(tap: .cghidEventTap)
        usleep(80_000)
    }
} else {
    let all = TISCreateInputSourceList(nil, true).takeRetainedValue() as! [TISInputSource]
    for s in all {
        let id = Unmanaged<CFString>.fromOpaque(TISGetInputSourceProperty(s, kTISPropertyInputSourceID)).takeUnretainedValue() as String
        if id.hasPrefix(a[2]) { print(id, TISEnableInputSource(s), TISSelectInputSource(s)) }
    }
}
S
hand="$shown/../hand"; swiftc -o "$hand" "$shown/../hand.swift" 2>&1 | grep error
key() { osascript -e "tell application \"System Events\" to $1" 2>&1; sleep "${2:-0.6}"; }
script() { cat ~/321CUE/*.txt; }

echo "== a folder is chosen"
api POST /api/pick-folder "{\"start\":\"$HOME\"}" > "$shown/../picked" & sleep 4; shot 2-folder; key 'key code 36' 1; wait $!
cat "$shown/../picked"; echo; ok "the folder" "$(cat "$shown/../picked")" "\"$HOME\""

echo "== voices"
api PATCH /api/settings '{"takes":1,"guide":false}'
api POST /api/generate '{}'; echo
began=$(date +%s)
for _ in $(seq 120); do
  now=$(state '(s["lines_waiting"], s["lines_generating"], (s["health"] or {}).get("detail"))'); [ "$now" != "${was:-}" ] && echo "$(($(date +%s) - began))s $now"; was=$now
  [ "$(state 's["lines_generating"]')" = 1 ] && break; sleep 1
done
quit; sleep 2; shot 3-asked
key 'key code 53' 2
ok "escape keeps it going" "$(up)" up
for _ in $(seq 300); do
  now=$(state '(s["lines_waiting"], s["lines_generating"], (s["health"] or {}).get("detail"))'); [ "$now" != "${was:-}" ] && echo "$(($(date +%s) - began))s $now"; was=$now
  case "$now" in "(0, 0,"*|"") break;; esac; sleep 1
done
shot 4-made
tail -5 ~/.local/share/321cue/speech.log
state '[(l["raw"][:12], len(l.get("takes") or [])) for l in s["lines"]]'
mkdir -p "$shown/voices"; find ~/321CUE -name '*.wav' -newer "$shown/1-opened.png" -exec cp {} "$shown/voices/" \; ; ls -la "$shown/voices"
osascript -e 'tell application "System Events" to tell process "321cue" to set size of window 1 to {1000, 680}' -e 'tell application "System Events" to tell process "321cue" to set position of window 1 to {15, 45}' 2>&1; sleep 1
quit; until_is 15 up gone
ok "it ends" "$(up)" gone
ok "the engine ends with it" "$(pgrep -fq 'speech.* worker' && echo up || echo gone)" gone

echo "== writing"
open "$app"; until_is 30 answers yes; sleep 4; shot 5-again
ok "it stands where it stood" "$(osascript -e 'tell application "System Events" to tell process "321cue" to get {position, size} of window 1' 2>&1)" "15, 45, 1000, 680"
if [ -n "${LINE:-}" ]; then
  "$hand" click $LINE; sleep 1
  key 'keystroke "abc"'; key 'keystroke "a" using command down'; key 'keystroke "c" using command down'
  echo "copied: $(pbpaste)"; case "$(pbpaste)" in *abc*) ok copy yes yes;; *) ok copy no yes;; esac
  key 'key code 124'; key 'keystroke "v" using command down' 1; shot 6-pasted
  key 'keystroke "z" using command down' 1; shot 7-undone
  "$hand" ime com.apple.inputmethod.Kotoeri.RomajiTyping; sleep 2
  before=$(script | wc -l)
  key 'keystroke "nihongo"' 1; shot 8-converting; key 'keystroke " "' 1; shot 9-candidates
  key 'key code 36' 1; shot 10-settled
  quit; until_is 15 up gone; ok "it ends with a line being written" "$(up)" gone
  ok "no line is added by the settling Enter" "$(script | wc -l)" "$before"
  case "$(script)" in *日本語*) ok "the line is kept" yes yes;; *) ok "the line is kept" no yes;; esac
  script
else quit; until_is 15 up gone; fi
log show --last 15m --predicate 'process == "321cue" AND messageType >= 16' --style compact 2>/dev/null | grep -vE 'siri|WebPrivacy|GenerativeModels|CandidateGeneration' | tail -20
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i 321
exit $bad
