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
making() { state '"yes" if s["lines_generating"] else "no"'; }
answers() { curl -s -m 2 -o /dev/null "$url/" && echo yes || echo no; }
quit() { osascript -e 'tell application id "com.nomadoor.321cue" to quit' 2>&1; }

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
} else if a[1] == "drag" {
    let (x, y, by) = (Double(a[2])!, Double(a[3])!, Double(a[4])!)
    func send(_ t: CGEventType, _ x: Double) {
        CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)!.post(tap: .cghidEventTap)
        usleep(40_000)
    }
    send(.mouseMoved, x); send(.leftMouseDown, x)
    for k in 1...10 { send(.leftMouseDragged, x + by * Double(k) / 10) }
    send(.leftMouseUp, x + by)
} else {
    let all = TISCreateInputSourceList(nil, true).takeRetainedValue() as! [TISInputSource]
    for s in all {
        let id = Unmanaged<CFString>.fromOpaque(TISGetInputSourceProperty(s, kTISPropertyInputSourceID)).takeUnretainedValue() as String
        if id == a[2] { print(id, TISEnableInputSource(s), TISSelectInputSource(s)) }
    }
}
S
hand="$shown/../hand"; swiftc -o "$hand" "$shown/../hand.swift" 2>&1 | grep error
key() { osascript -e "tell application \"System Events\" to $1" 2>&1; sleep "${2:-0.6}"; }
script() { cat ~/321CUE/*.txt; }
japanese=com.apple.inputmethod.Kotoeri.RomajiTyping
"$hand" ime $japanese; "$hand" ime $japanese.Japanese; sleep 3; "$hand" ime com.apple.keylayout.ABC; "$hand" ime com.apple.keylayout.US

menus() { osascript -e 'tell application "System Events" to tell process "321cue" to get name of menu bar items of menu bar 1' 2>&1; }
# First in English, as GitHub's Mac is, then from nothing again on a Mac in Japanese.
defaults read -g AppleLanguages | tr -d '\n '; echo
open "$app"; until_is 60 answers yes; sleep 5
ok "it opens" "$(answers)" yes
ok "in English" "$(menus)" "Apple, 321CUE, Edit, Window"
ok "the sample in English" "$(ls ~/321CUE)" "$(printf 'Welcome to 321CUE!.takes\nWelcome to 321CUE!.txt')"
api POST /api/pick-folder "{\"start\":\"$HOME\",\"label\":\"Use this folder\"}" > /dev/null & sleep 4; shot 0-english; key 'key code 53' 1; wait $!
quit; until_is 15 up gone; ok "it ends" "$(up)" gone
rm -rf ~/321CUE ~/.local/share/321cue ~/Library/WebKit/com.nomadoor.321cue
defaults write com.nomadoor.321cue AppleLanguages '(ja)'

open "$app"; until_is 60 answers yes; sleep 5
ok "in Japanese" "$(menus)" "Apple, 321CUE, 編集, ウインドウ"
ok "the sample in Japanese" "$(ls ~/321CUE | grep -c '^321CUEへようこそ')" 2
shot 1-opened
osascript -e 'tell application "System Events" to tell process "321cue" to get {name, position, size} of windows' 2>&1
ls -R ~/321CUE | head -20


echo "== a folder is chosen"
api POST /api/pick-folder "{\"start\":\"$HOME\",\"label\":\"このフォルダにする\"}" > "$shown/../picked" & sleep 4; shot 2-folder; key 'key code 36' 1; wait $!
cat "$shown/../picked"; echo; ok "the folder" "$(cat "$shown/../picked")" "\"$HOME\""

echo "== put away, and back from the Dock"
away() { osascript -e 'tell application "System Events" to tell process "321cue" to get value of attribute "AXMinimized" of window 1' 2>&1; }
osascript -e 'tell application "System Events" to tell process "321cue" to set value of attribute "AXMinimized" of window 1 to true'; sleep 2
ok "it is put away" "$(away)" true
open "$app"; sleep 2; ok "it comes back" "$(away)" false

api PATCH /api/settings '{"takes":1,"guide":false}'
osascript -e 'tell application "System Events" to tell process "321cue" to set size of window 1 to {980, 640}' -e 'tell application "System Events" to tell process "321cue" to set position of window 1 to {10, 40}' 2>&1; sleep 1
quit; until_is 15 up gone
ok "it ends" "$(up)" gone

echo "== writing"
open "$app"; until_is 30 answers yes; sleep 4; shot 5-again
ok "it stands where it stood" "$(osascript -e 'tell application "System Events" to tell process "321cue" to get {position, size} of window 1' 2>&1)" "10, 40, 980, 640"
if [ -n "${LINE:-}" ]; then
  "$hand" click 120 264; sleep 2; "$hand" click $LINE; sleep 1; shot 5-line
  key 'keystroke "abc"'; key 'keystroke "a" using command down'; key 'keystroke "c" using command down'
  echo "copied: $(pbpaste)"; case "$(pbpaste)" in *abc*) ok copy yes yes;; *) ok copy no yes;; esac
  key 'key code 124'; key 'keystroke "v" using command down' 1; shot 6-pasted
  key 'keystroke "z" using command down' 1; shot 7-undone
  # A keyboard chosen from outside reaches the line being written when 321CUE is come back to.
  "$hand" ime $japanese.Japanese; sleep 1; osascript -e 'tell application "Finder" to activate'; sleep 1; open "$app"; sleep 2
  key 'key code 124'; before=$(script | wc -l)
  key 'keystroke "nihongo"' 1; shot 8-converting; key 'keystroke " "' 1; shot 9-candidates
  key 'key code 36' 1; shot 10-settled
  # Settled without choosing among candidates, too.
  key 'keystroke "desu"' 1; key 'key code 36' 1; shot 11-settled-kana
  quit; until_is 15 up gone; ok "it ends with a line being written" "$(up)" gone
  ok "no line is added by the settling Enter" "$(script | wc -l)" "$before"
  case "$(script)" in *日本語です*) ok "the line is kept" yes yes;; *) ok "the line is kept" no yes;; esac
  script
fi
echo "== voices"
printf '@ニナ 今日はマックで話しています。\n@イチ(驚いて) ちゃんと声になった！\n' >> ~/321CUE/*.txt
open "$app"; until_is 30 answers yes; sleep 4
api POST /api/generate '{}'; echo
began=$(date +%s)
for _ in $(seq 120); do
  now=$(state '(s["lines_waiting"], s["lines_generating"], (s["health"] or {}).get("detail"))'); [ "$now" != "${was:-}" ] && echo "$(($(date +%s) - began))s $now"; was=$now
  [ "$(making)" = yes ] && break; sleep 1
done
if [ "$(making)" != yes ]; then
  # GitHub's Mac has only a borrowed GPU: when the engine cannot use it, its voices are made without one.
  grep -m1 -n . ~/.local/share/321cue/speech.log; grep -niE 'error|fail|assert|device|abort' ~/.local/share/321cue/speech.log | head -20
  engine=$(ls -d ~/.local/share/321cue/engines/speech-*/); "$engine/speech" devices
  mv "$engine/speech" "$engine/speech.real"
  printf '#!/bin/sh\nd=$(dirname "$0")\nif [ "$1" = worker ]; then exec "$d/speech.real" "$@" --device CPU; fi\nexec "$d/speech.real" "$@"\n' > "$engine/speech"; chmod +x "$engine/speech"
  api POST /api/generate '{}'; echo; began=$(date +%s)
  until_is 120 making yes
fi
quit; sleep 2; shot 3-asked
key 'key code 53' 2
ok "escape keeps it going" "$(up)" up
for _ in $(seq 300); do
  now=$(state '(s["lines_waiting"], s["lines_generating"], (s["health"] or {}).get("detail"))'); [ "$now" != "${was:-}" ] && echo "$(($(date +%s) - began))s $now"; was=$now
  case "$now" in "(0, 0,"*|"") break;; esac; sleep 1
done
shot 4-made
# The first clip of the timeline taken 50px to the right: 2 seconds, kept beside the script.
"$hand" click 120 264; sleep 2; "$hand" drag 480 494 50; sleep 2; shot 4-moved
gaps=$(python3 -c 'import glob,json,os; print(*[l["gap"] for f in glob.glob(os.path.expanduser("~/321CUE/*.json")) for l in json.load(open(f))["lines"] if l.get("gap")])')
case "$gaps" in 1.[789]*|2.[012]*) ok "a clip is moved" yes yes;; *) ok "a clip is moved" "$gaps" "about 2.0";; esac
# The first line of a new script stays in sight when Enter takes the caret from it.
"$hand" ime com.apple.keylayout.ABC; "$hand" click 169 239; sleep 2
key 'keystroke "abc"' 1; key 'key code 36' 2; shot 12-new-script
ok "a new script" "$(ls ~/321CUE/*.txt | wc -l | tr -d ' ')" 2
screencapture -x -R440,140,200,26 "$shown/../line.png"; sips -s format bmp "$shown/../line.png" --out "$shown/../line.bmp" > /dev/null
ok "its first line is seen" "$(python3 -c 'import sys; print("yes" if len(set(open(sys.argv[1], "rb").read()[200:])) > 12 else "no")' "$shown/../line.bmp")" yes
tail -3 ~/.local/share/321cue/speech.log
state '[(l["raw"][:12], len(l.get("takes") or [])) for l in s["lines"]]'
mkdir -p "$shown/voices"; find ~/321CUE -name '*.wav' -newer "$shown/1-opened.png" -exec cp {} "$shown/voices/" \; ; ls -la "$shown/voices"
quit; until_is 15 up gone
ok "the engine ends with it" "$(pgrep -fq 'speech.* worker' && echo up || echo gone)" gone
log show --last 15m --predicate 'process == "321cue" AND messageType >= 16' --style compact 2>/dev/null | grep -vE 'siri|WebPrivacy|GenerativeModels|CandidateGeneration' | tail -20
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i 321
exit $bad
