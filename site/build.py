#!/usr/bin/env python3
"""Puts 321CUE's own page into the site: site/app/{index.html,app.js,style.css,data.js,faces/},
and the version of the latest release under the download buttons of site/index.html.

Run again after web/ changes:  python3 site/build.py
"""
import json, re, shutil, subprocess
from pathlib import Path

site = Path(__file__).parent
root, app = site.parent, site / "app"
main = (root / "src/main.rs").read_text()
parts = re.findall(r'include_str!\("\.\./(web/js/[^"]+)"\)', main)
assert parts and set(parts) == {f"web/js/{p.name}" for p in (root / "web/js").glob("*.js")}, "app.js is put together from other files now"
(app / "app.js").write_text("".join((root / p).read_text() for p in parts))
shutil.copy(root / "web/style.css", app / "style.css")
(app / "faces").mkdir(exist_ok=True)
for f in ("young-woman.svg", "young-man.svg"):
    shutil.copy(root / "web/faces" / f, app / "faces" / f)

html = (root / "web/index.html").read_text()
def put(old, new):
    global html
    assert html.count(old) == 1, old
    html = html.replace(old, new)
put('<link rel="stylesheet" href="/style.css">', '<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="embed.css">')
put('<script src="/theme.js"></script>', '<script>document.documentElement.dataset.theme = "dark";</script>')
put('<script src="/app.js"></script>', "".join(f'<script src="{s}.js"></script>' for s in ("voices", "data", "fake", "app", "demo")))
(app / "index.html").write_text(html)

# The acting words that have voices here, in the app's order and groups.
preset = json.loads((root / "presets/irodori_v5.json").read_text())
voices = (app / "voices.js").read_text()
voiced = set(re.findall(r"@ニナ\(([^)]+)\) もういい", voices))
written = set(re.findall(r"@[^(\s]+\(([^)]+)\)", voices))   # and those of the other lines, for their colors
KINDS = {"joy": "喜び", "trust": "信頼", "fear": "恐れ", "surprise": "驚き", "sadness": "悲しみ", "disgust": "嫌悪", "anger": "怒り", "anticipation": "期待", "none": "感情でないもの"}
items = []
for e in preset["entries"]:
    for w in e["ja"]:
        if e["kind"] != "event" and w in {x for l in written for x in l.split("、")}:
            items.append({"group": e["group"], "label": w, "scoped": False, "tag": e.get("tag", "")})
# The sounds that have voices here.
sounds = [{"group": e["group"], "label": e["ja"][0], "scoped": False, "tag": e["tag"]} for e in preset["entries"] if e["kind"] == "event" and f"({e['ja'][0]})" in voices]
sounds.sort(key=lambda s: s["label"] != "あくび")   # the one with a voice here comes first
# Two put together (眠そうに、ゆっくり) stand under the first one's color.
items += [{**next(i for i in items if i["label"] == l.split("、")[0]), "label": l} for l in sorted(written) if "、" in l]
assert written <= {i["label"] for i in items}, written - {i["label"] for i in items}
(app / "data.js").write_text(f"const ACTING = {json.dumps({'acting': {'groups': list(KINDS.items()), 'items': [i for i in items if i['label'] in voiced]}, 'known': items, 'sound': {'groups': list(KINDS.items()), 'items': sounds}}, ensure_ascii=False)};\n")

# The version the download buttons give: the latest release, not the one being made (Cargo.toml).
tag = subprocess.run(["gh", "release", "view", "-R", "nomadoor/321CUE", "--json", "tagName", "--jq", ".tagName"], check=True, capture_output=True, text=True).stdout.strip()
page, n = re.subn(r'(<p class="ver"><span>)[^<]*', lambda m: m[1] + tag, (site / "index.html").read_text())
assert tag and n == 2
(site / "index.html").write_text(page)
