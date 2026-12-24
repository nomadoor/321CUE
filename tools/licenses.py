# Writes THIRD_PARTY.txt: the licences of everything built into 321CUE. Run again after changing Cargo.lock.
import collections, glob, json, os, subprocess
texts, missing = collections.defaultdict(set), []
# By the name of the repository, for what comes without its licence.
notice = {os.path.basename(f)[:-4]: open(f, encoding="utf8").read().strip() for f in glob.glob("tools/notices/*.txt")}
for target in ("x86_64-pc-windows-gnu", "x86_64-unknown-linux-gnu", "aarch64-apple-darwin"):
    m = json.loads(subprocess.check_output(["cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", target]))
    used = {n["id"] for n in m["resolve"]["nodes"]}
    for p in m["packages"]:
        if p["id"] not in used or not p["source"]:
            continue
        name, d = f'{p["name"]} {p["version"]} ({p["license"]})', os.path.dirname(p["manifest_path"])
        files = [f for f in glob.glob(glob.escape(d) + "/*") if os.path.isfile(f) and os.path.basename(f).upper().startswith(("LICEN", "COPYING", "NOTICE", "UNLICENSE"))]
        for f in files:
            texts[open(f, encoding="utf8", errors="replace").read().strip()].add(name)
        repo = (p["repository"] or "").rstrip("/").split("/")[-1]
        if not files and repo in notice:
            texts[notice[repo]].add(name)
        elif not files:
            missing.append(f'{name} {p["repository"] or ""}')
texts[open("tools/windows/WebView2Loader.LICENSE.txt", encoding="utf8").read().strip()].add("WebView2Loader.dll (Microsoft)")
texts[notice["tabler-icons"]].add("Tabler Icons (MIT)")
texts[notice["Irodori-TTS"]].add("Irodori-TTS, docs/tags.csv (MIT)")
with open("THIRD_PARTY.txt", "w", encoding="utf8") as o:
    o.write("321CUE is built with the software below.\n")
    for t, names in sorted(texts.items(), key=lambda x: sorted(x[1])):
        o.write("\n" + "=" * 78 + "\n" + "\n".join(sorted(names)) + "\n" + "-" * 78 + "\n" + t + "\n")
    if missing:
        o.write("\n" + "=" * 78 + "\nNo licence file in the package; the licence is the one named:\n" + "\n".join(sorted(set(missing))) + "\n")
print(len(texts), "texts,", len(set(missing)), "without a file")
