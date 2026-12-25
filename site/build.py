#!/usr/bin/env python3
"""Puts 321CUE's own page into the site: site/app/{index.html,app.js,style.css,data.js},
the version of the latest release under the download buttons of site/index.html, and the same page
in English at site/en/index.html, with the words of site/en.json.

Run again after web/ changes:  python3 site/build.py
"""
import hashlib, json, re, shutil, subprocess
from pathlib import Path

site = Path(__file__).parent
root, app = site.parent, site / "app"
main = (root / "src/main.rs").read_text()
parts = re.findall(r'include_str!\("\.\./(web/js/[^"]+)"\)', main)
assert parts and set(parts) == {f"web/js/{p.name}" for p in (root / "web/js").glob("*.js")}, "app.js is put together from other files now"
(app / "app.js").write_text("".join((root / p).read_text() for p in parts))
# All of these run in one page: a name of the app's the same as one of the figures' hides it, or stops the page.
top = lambda f: set(re.findall(r"^(?:const|let|var|class|(?:async )?function) (\w+)", (app / f).read_text(), re.M))
ours = {"DEMO", "ACTING"}.union(*(top(f) for f in ("voices.js", "fake.js", "demo.js")))
assert not ours & top("app.js"), f"named the same in the app and the figures: {ours & top('app.js')}"
shutil.copy(root / "web/style.css", app / "style.css")

html = (root / "web/index.html").read_text()
def put(old, new):
    global html
    assert html.count(old) == 1, old
    html = html.replace(old, new)
put('<link rel="stylesheet" href="/style.css">', '<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="embed.css">')
put('<script src="/theme.js"></script>', '<script>document.documentElement.dataset.theme = "dark"; document.documentElement.lang = parent.document.documentElement.lang;</script>')
# demo.js comes before app.js: it holds back focus(), and app.js puts the caret in the script as soon as
# it has run. The other way round, a demo.js slow to come let that caret scroll the page around to it.
put('<script src="/app.js"></script>', "".join(f'<script src="{s}.js"></script>' for s in ("voices", "data", "fake", "demo", "app")))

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
            items.append({"group": e["group"], "label": w, "scoped": False, "tag": e.get("tag", ""), "en": e.get("tag", "").strip("[]<>")})
# The sounds to choose from in the figure of the fillers (the first has a voice there), and with them those in the other scripts.
offered = ["くすくす", "ふふっ", "深いため息", "ため息", "息をのむ", "咳払い"]
sounds = [{"group": e["group"], "label": e["ja"][0], "scoped": False, "tag": e["tag"], "en": e["tag"].strip("[]<>")} for e in preset["entries"] if e["kind"] == "event" and (e["ja"][0] in offered or f"({e['ja'][0]})" in voices)]
assert set(offered) <= {s["label"] for s in sounds}
# Two put together (眠そうに、ゆっくり) stand under the first one's color.
items += [{**next(i for i in items if i["label"] == l.split("、")[0]), "label": l, "en": ", ".join(i["en"] for w in l.split("、") for i in items if i["label"] == w)} for l in sorted(written) if "、" in l]
assert written <= {i["label"] for i in items}, written - {i["label"] for i in items}
(app / "data.js").write_text(f"const ACTING = {json.dumps({'acting': {'groups': list(KINDS.items()), 'items': [i for i in items if i['label'] in voiced]}, 'known': items, 'sounds': sounds, 'sound': {'groups': list(KINDS.items()), 'items': sorted((s for s in sounds if s['label'] in offered), key=lambda s: offered.index(s['label']))}}, ensure_ascii=False)};\n")

# The version the download buttons give: the latest release, not the one being made (Cargo.toml).
tag = subprocess.run(["gh", "release", "view", "-R", "nomadoor/321CUE", "--json", "tagName", "--jq", ".tagName"], check=True, capture_output=True, text=True).stdout.strip()
page, n = re.subn(r'(<p class="ver"><span>)[^<]*', lambda m: m[1] + tag, (site / "index.html").read_text())
assert tag and n == 2

# Every file is asked for with a name of this build, so a browser never puts a kept old one among the new.
files = [site / "site.js", site / "style.css", *sorted(p for p in app.iterdir() if p.suffix in (".js", ".css"))]
v = hashlib.sha256(b"".join(p.read_bytes() for p in files) + html.encode()).hexdigest()[:8]
def stamp(text, want):
    text, n = re.subn(r'((?:href|src)="[a-z]+\.(?:js|css))(?:\?v=\w+)?"', rf'\1?v={v}"', text)
    assert n == want, n
    return text
(app / "index.html").write_text(stamp(html, 7))
page = stamp(page, 2)
(site / "index.html").write_text(page)

# In English. A longer phrase goes first, as it may hold a shorter one.
for ja, en in sorted(json.loads((site / "en.json").read_text()).items(), key=lambda x: -len(x[0])):
    assert ja in page, f"not in site/index.html any more: {ja}"
    page = page.replace(ja, en)
page = re.sub(r'((?:href|src)=")(style\.css|site\.js|favicon\.ico)', r"\1../\2", page)
left = [l for l in re.sub(r'lang="ja"[^<]*<|<!--.*?-->', "", page).split("\n") if re.search("[ぁ-んァ-ヶ一-龥]", l)]
assert not left, f"no English in site/en.json: {left}"
(site / "en").mkdir(exist_ok=True)
(site / "en/index.html").write_text(page)
