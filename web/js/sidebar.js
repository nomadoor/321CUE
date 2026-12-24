// ---------- routing ----------
let cameFrom = "#/people";
function route() {
  hideEdges();
  // 設定 is a window over the page, not a page: an old link to it opens it over the script.
  if (location.hash === "#/settings") { history.replaceState(null, "", cameFrom.startsWith("#/person/") ? "#/" : cameFrom); openSettings(); }
  const m = location.hash.match(/^#\/person\/(.+)$/);
  const fm = location.hash.match(/^#\/folder\/(.*)$/);
  const view = m ? "person" : fm ? "folder" : location.hash === "#/home" ? "home" : location.hash.startsWith("#/people") ? "people" : "script";
  folderPage = fm ? decodeURIComponent(fm[1]) : null;
  hidePop();
  // The persona page shows once its data is in, so it never appears half filled and then moves.
  if (view !== "person") for (const v of ["script", "person", "home", "people", "folder"]) $(`view-${v}`).hidden = v !== view;
  document.body.classList.toggle("at-home", view === "home");
  if (view === "people") paintPeople();
  // The persona page's ← goes back where it was opened from: the script, the list, a folder.
  if (m) {
    openPerson(decodeURIComponent(m[1]));
  } else {
    personName = null;
    cameFrom = location.hash || "#/";
  }
  if (view === "home") paintHome();
  // Asked for again, as the open script may have been written on since: its date.
  if (view === "folder") { paintFolder(); loadScripts(); }
  // What changed while it was not seen (a name, takes made) is not on its text yet.
  if (view === "script") { paintMarks(); paintTimeline(); fitAllLabels(); refresh(false).catch(console.error); }
  paintSide();
}
window.addEventListener("hashchange", route);
// Over everything, the sidebar too: moved out of the page's column.
document.body.append($("view-settings"), $("view-export"));
// A window over the page (設定, 書き出し): it fades in and out; ✕, Esc or a press outside closes it.
function openModal(v) {
  v.classList.remove("closing");
  v.hidden = false;
}
function closeModal(v, after) {
  if (v.hidden || v.classList.contains("closing")) return;
  hidePop();
  v.classList.add("closing");
  // Opened again meanwhile: it stays.
  const done = () => { if (!v.classList.contains("closing")) return; v.classList.remove("closing"); v.hidden = true; if (after) after(); };
  // As long as its fade (style.css); at once without it (reduced motion).
  setTimeout(done, getComputedStyle(v).animationName === "none" ? 0 : 110);
}
function openSettings() {
  openModal($("view-settings"));
  paintSettings();
  paintSide();
}
function closeSettings() { closeModal($("view-settings"), paintSide); }
$("to-settings").onclick = e => { e.preventDefault(); $("view-settings").hidden ? openSettings() : closeSettings(); };
$("settings-close").onclick = closeSettings;
$("export-close").onclick = () => closeModal($("view-export"));
// Pressed outside the window (on the dimmed page), it closes; a menu of its own does not count.
$("view-settings").addEventListener("pointerdown", e => { if (e.target === $("view-settings")) closeSettings(); });
$("view-export").addEventListener("pointerdown", e => { if (e.target === $("view-export")) closeModal($("view-export")); });
window.addEventListener("keydown", e => {
  const v = [$("view-export"), $("view-settings")].find(x => !x.hidden);
  if (e.key !== "Escape" || !v || e.isComposing) return;
  if (floating()) return;
  e.preventDefault(); e.stopImmediatePropagation();
  v === $("view-settings") ? closeSettings() : closeModal(v);
}, true);

// ---------- sidebar ----------
function paintSide() {
  if (!state) return;
  paintScripts();
  const over = !$("view-settings").hidden;
  $("nav-people").classList.toggle("current", !over && location.hash.startsWith("#/people") || location.hash.startsWith("#/person/"));
  $("to-settings").classList.toggle("current", !$("view-settings").hidden);
  const h = state.health;
  paintNote();
}

// Scripts under the root folder, as a tree. Opening one replaces the open script on the server.
let scriptList = [];      // paths relative to the root, like "カフェ/第1話.txt"
let recentScripts = [];
let currentRel = "";
const stemOf = p => p.split("/").pop().replace(/\.txt$/, "");
const dirOf = p => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
const openDirs = new Set(JSON.parse(localStorage.getItem("cue.openDirs") || "[]"));
// A script becoming the open one opens its folders, once; after that they stay as the hand leaves them.
let dirsOpenedFor = null;
function openDirsOf(rel) {
  if (rel === dirsOpenedFor) return;
  dirsOpenedFor = rel;
  const parts = rel.split("/").slice(0, -1);
  for (let k = 1; k <= parts.length; k++) openDirs.add(parts.slice(0, k).join("/"));
  localStorage.setItem("cue.openDirs", JSON.stringify([...openDirs]));
}
async function loadScripts() {
  const r = await fetch("/api/scripts");
  if (r.ok) {
    const x = await r.json();
    scriptList = x.scripts; scriptDirs = x.dirs || []; scriptOrder = x.order || {}; scriptTimes = x.changed || {}; recentScripts = x.recent || []; currentRel = x.current || "";
    openDirsOf(currentRel);
  }
  paintSide();
  if (!$("view-home").hidden) paintHome();
  if (folderPage !== null) paintFolder();
}
// The tree is drawn again only when the scripts, the folders, their order, the open one, the open
// folders, the chosen ones or the page change, not on every save.
let scriptsKey = "";
let scriptDirs = [];      // every folder, empty ones too
let scriptTimes = {};     // when each was last changed
let scriptOrder = {};     // per folder, the names as the hand left them
// The sidebar's choice: scripts ("f:a/b.txt") and folders ("d:a/b"). Pressed alone, an item is
// the choice; with Ctrl or Shift, or by a box drawn from where there is no item, more are.
let sideSel = new Set();
let sideActive = false;   // the hand was last in the sidebar: Delete and F2 act on its choice
let folderPage = null;    // the folder shown in the main place, when one is
const baseOf = p => p.split("/").pop();
const keyOf = n => n.dataset.rel ? `f:${n.dataset.rel}` : `d:${n.dataset.dir}`;
// A folder's scripts in the order the hand left them; those it never placed after, by name.
// Numbers in a name count as numbers: 第2話 stands before 第10話.
const byName = (a, b) => a.localeCompare(b, "ja", { numeric: true });
function sortedFiles(dir, files) {
  const o = scriptOrder[dir] || [];
  const at = f => { const k = o.indexOf(baseOf(f)); return k < 0 ? 1e9 : k; };
  return [...files].sort((a, b) => at(a) - at(b) || byName(a, b));
}
// How a page of tiles is shown and ordered: kept in this browser, for each page apart.
function tilesLook(bar, box, key, sorts, paint) {
  const at = { look: localStorage.getItem(`cue.${key}.look`) || "small", sort: localStorage.getItem(`cue.${key}.sort`) || sorts[0][0] };
  const set = (what, v) => { at[what] = v; localStorage.setItem(`cue.${key}.${what}`, v); paint(); show(); };
  const show = () => { paintChoice(bar, "look", at.look); box.className = `tiles ${at.look}`; };
  const [by, ...looks] = bar.querySelectorAll("button");
  for (const b of looks) b.onclick = () => set("look", b.dataset.look);
  by.onclick = () => {
    if (floating()) { hidePop(); return; }
    showMenu(by.getBoundingClientRect(), menu => {
      for (const [v, label] of sorts) opt(menu, label, () => { hidePop(); set("sort", v); }, { tick: at.sort === v });
    }, { align: "right" });
  };
  show();
  return at;
}
// The day it was last changed, for the list.
function dayOf(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return d.toLocaleDateString(LANG, { year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric", month: "short", day: "numeric" });
}
const folderLook = tilesLook($("fp-look"), $("fp-grid"), "folder", [["side", T`サイドバーの順`], ["name", T`名前`], ["changed", T`更新した日`]], () => paintFolder());
const filesIn = dir => sortedFiles(dir, scriptList.filter(f => dirOf(f) === dir));
const dirsIn = dir => scriptDirs.filter(d => dirOf(d) === dir).sort((a, b) => byName(baseOf(a), baseOf(b)));
function saveOpenDirs() { localStorage.setItem("cue.openDirs", JSON.stringify([...openDirs])); }
// A persona asked for is the page already, though the script stays in sight until its data is in.
const onScript = () => !$("view-script").hidden && $("view-settings").hidden && personName === null;
function paintScripts() {
  const box = $("scripts");
  // A name being typed in is not drawn over, nor is what the hand holds.
  if (box.querySelector(".naming") || document.body.classList.contains("side-dragging")) return;
  const key = JSON.stringify([scriptList, scriptDirs, scriptOrder, currentRel, [...openDirs], [...sideSel], onScript(), folderPage]);
  if (key === scriptsKey) return;
  scriptsKey = key;
  box.textContent = "";
  const files = currentRel && !scriptList.includes(currentRel) ? [...scriptList, currentRel] : scriptList;
  const draw = (dir, depth) => {
    for (const full of dirsIn(dir)) {
      const open = openDirs.has(full);
      const a = el("div", "item folder" + (open ? " open" : "") + (sideSel.has(`d:${full}`) ? " sel" : "") + (folderPage === full && $("view-settings").hidden ? " current" : ""));
      a.dataset.dir = full;
      a.style.paddingLeft = `${10 + depth * 16}px`;
      a.innerHTML = `${svg("folder", "ic dir")}<span class="name"></span><span class="caret">${svg("chev")}</span>`;
      a.querySelector(".name").textContent = baseOf(full);
      box.appendChild(a);
      if (open) draw(full, depth + 1);
    }
    for (const f of sortedFiles(dir, files.filter(x => dirOf(x) === dir))) {
      const isCur = f === currentRel && onScript();
      const a = el("a", "item file" + (isCur ? " current" : "") + (sideSel.has(`f:${f}`) ? " sel" : ""));
      a.dataset.rel = f;
      a.draggable = false;
      a.style.paddingLeft = `${10 + depth * 16}px`;
      a.href = "#/";
      a.innerHTML = `${svg("file")}<span class="name"></span>`;
      a.querySelector(".name").textContent = stemOf(f);
      a.onclick = e => e.preventDefault();
      box.appendChild(a);
    }
  };
  draw("", 0);
}
function toggleDir(dir) {
  openDirs.has(dir) ? openDirs.delete(dir) : openDirs.add(dir);
  saveOpenDirs();
  paintScripts();
}
// An item pressed (and let go without moving): it becomes the choice and is opened, a script to
// be written, a folder to be seen; with Ctrl or Shift it is added to the choice, or taken off it.
function pressItem(n, e) {
  const k = keyOf(n);
  if (e.ctrlKey || e.metaKey || e.shiftKey) {
    sideSel = new Set(sideSel);
    sideSel.has(k) ? sideSel.delete(k) : sideSel.add(k);
    paintScripts();
    return;
  }
  sideSel = new Set([k]);
  if (n.dataset.rel) {
    const f = n.dataset.rel;
    if (f !== currentRel) openScript(f);
    else if ($("view-script").hidden) location.hash = "#/";
    paintScripts();
  } else {
    location.hash = `#/folder/${encodeURIComponent(n.dataset.dir)}`;
  }
}
// Where new things go: in the folder shown, else in the folder last chosen, or the last chosen
// script's folder; with nothing chosen, at the top.
function placeDir() {
  if (folderPage !== null && !$("view-folder").hidden) return folderPage;
  const k = [...sideSel].pop();
  if (!k) return "";
  const d = k.startsWith("d:") ? k.slice(2) : dirOf(k.slice(2));
  return d === "" || scriptDirs.includes(d) ? d : "";
}
// A new script in a folder ("" the top), named 無題 (無題2, …), opened at once to be written in.
function newScript(dir = "") {
  const taken = new Set(scriptList.filter(n => dirOf(n) === dir).map(stemOf));
  let name = T`無題`;
  for (let k = 2; taken.has(name); k++) name = T`無題${k}`;
  if (dir) { openDirs.add(dir); saveOpenDirs(); }
  const rel = dir ? `${dir}/${name}` : name;
  sideSel = new Set([`f:${rel}.txt`]);
  // It goes at the top of its folder, where it is seen.
  const names = [`${name}.txt`, ...filesIn(dir).map(baseOf)];
  scriptOrder = { ...scriptOrder, [dir]: names };
  api("PUT", "/api/order", { dir, names });
  openScript(rel);
}
// A copy of a script, just under it, opened: what is tried on it leaves the first as it was.
async function dupScript(rel) {
  if (rel === currentRel) { for (const row of rows) commitRow(row); if (view === "text") await savePlain(); await saving; }
  const r = await send("POST", "/api/scripts/duplicate", { name: rel });
  if (!r.ok) { flash(await said(r), 5000); return; }
  const { name } = await r.json(), dir = dirOf(rel);
  const names = filesIn(dir).map(baseOf);
  names.splice(names.indexOf(baseOf(rel)) + 1, 0, baseOf(name));
  scriptOrder = { ...scriptOrder, [dir]: names };
  await api("PUT", "/api/order", { dir, names });
  sideSel = new Set([`f:${name}`]);
  await openScript(name);
}
// A new folder: made at once as 新しいフォルダ (…2, …), its name then typed in where it stands.
async function newFolder(dir = "") {
  const taken = new Set(scriptDirs.filter(d => dirOf(d) === dir).map(baseOf));
  let name = T`新しいフォルダ`;
  for (let k = 2; taken.has(name); k++) name = T`新しいフォルダ${k}`;
  const full = dir ? `${dir}/${name}` : name;
  if (!await api("POST", "/api/folders", { name: full })) return;
  if (dir) { openDirs.add(dir); saveOpenDirs(); }
  scriptDirs = [...scriptDirs, full];
  sideSel = new Set([`d:${full}`]);
  paintScripts();
  const n = $("scripts").querySelector(`.item.folder[data-dir="${CSS.escape(full)}"]`);
  if (n) nameItem(n);
  loadScripts();
}
$("new-script").onclick = () => newScript(placeDir());
$("new-folder").onclick = () => newFolder(placeDir());
$("scripts-head").onclick = e => { if (!e.target.closest("button")) { sideSel = new Set(); location.hash = "#/folder/"; } };

// An item's name typed in where it stands (F2, the menu): Enter or leaving it keeps it, Esc not.
// The open script's title follows each letter.
function nameItem(n) {
  const nm = n.querySelector(".name");
  const isDir = !n.dataset.rel;
  const from = isDir ? n.dataset.dir : n.dataset.rel;
  const was = nm.textContent;
  const isCur = !isDir && from === currentRel;
  n.classList.add("naming");
  nm.contentEditable = "plaintext-only";
  nm.spellcheck = false;
  nm.focus();
  const r = document.createRange(); r.selectNodeContents(nm);
  getSelection().removeAllRanges(); getSelection().addRange(r);
  const live = () => { if (isCur && !$("title").isContentEditable) { $("title").textContent = nm.textContent.trim() || was; document.title = `${nm.textContent.trim() || was} — 321CUE`; } };
  let done = false;
  const end = async keep => {
    if (done) return; done = true;
    nm.removeAttribute("contenteditable");
    n.classList.remove("naming");
    const name = nm.textContent.trim();
    if (!keep || !name || name === was) { nm.textContent = was; if (isCur) { $("title").textContent = was; document.title = `${was} — 321CUE`; } return; }
    if (isCur) { for (const row of rows) commitRow(row); await saving; }
    const res = await send("POST", "/api/rename", { from, name, dir: isDir });
    if (!res.ok) { flash(await said(res)); nm.textContent = was; scriptsKey = ""; paintScripts(); return; }
    const to = (dirOf(from) ? `${dirOf(from)}/` : "") + name + (isDir ? "" : ".txt");
    if (isDir) {
      const moved = d => d === from ? to : d.startsWith(`${from}/`) ? to + d.slice(from.length) : d;
      for (const d of [...openDirs]) if (moved(d) !== d) { openDirs.delete(d); openDirs.add(moved(d)); }
      saveOpenDirs();
      if (folderPage !== null && moved(folderPage) !== folderPage) history.replaceState(null, "", `#/folder/${encodeURIComponent(moved(folderPage))}`), folderPage = moved(folderPage);
      sideSel = new Set([`d:${to}`]);
    } else sideSel = new Set([`f:${to}`]);
    await loadScripts();
    if (folderPage !== null) paintFolder();
  };
  nm.oninput = live;
  nm.onkeydown = e => {
    if (e.isComposing) return;
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); end(true); nm.blur(); }
    if (e.key === "Escape") { e.preventDefault(); end(false); nm.blur(); }
  };
  nm.onblur = () => end(true);
}

// Taken out: scripts and folders go, with their takes, to a place in the root the sidebar does not
// show; the note that says so can put them back.
async function trashSel(keys = [...sideSel]) {
  const items = keys.map(k => k.startsWith("d:") ? `${k.slice(2)}/` : k.slice(2));
  if (!items.length) return;
  if (items.some(i => i === currentRel || (i.endsWith("/") && currentRel.startsWith(i)))) { for (const row of rows) commitRow(row); await saving; }
  const r = await send("POST", "/api/trash", { items, untitled: T`無題` });
  if (!r.ok) { flash(await said(r), 5000); await loadScripts(); return; }
  const { id } = await r.json();
  sideSel = new Set();
  const what = items.length === 1 ? T`「${stemOf(items[0].replace(/\/$/, ""))}」` : T`${items.length} 個`;
  flashAct(T`${what}を削除しました`, T`元に戻す`, async () => {
    const b = await send("POST", "/api/trash/restore", { id });
    if (!b.ok) flash(await said(b), 5000);
    await loadScripts();
    if (folderPage !== null) paintFolder();
  });
  await loadScripts();
  if (folderPage !== null) paintFolder();
}
// The note at the foot, with one thing to do; it stays a little longer than a plain one.
function flashAct(msg, label, fn) {
  const n = $("notice");
  n.textContent = "";
  n.append(el("span", "", msg));
  const b = el("button", "nact", label);
  b.onclick = () => { n.hidden = true; fn(); };
  n.appendChild(b);
  n.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { n.hidden = true; }, 8000);
}

// The menu of an item (pressed with the right button), or of the empty place (the top level).
function sideMenu(e, n) {
  e.preventDefault();
  hidePop();
  if (n && !sideSel.has(keyOf(n))) { sideSel = new Set([keyOf(n)]); paintScripts(); n = $("scripts").querySelector(n.dataset.rel ? `.item[data-rel="${CSS.escape(n.dataset.rel)}"]` : `.item[data-dir="${CSS.escape(n.dataset.dir)}"]`); }
  const dir = !n ? "" : n.dataset.rel ? dirOf(n.dataset.rel) : n.dataset.dir;
  showMenu({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, menu => {
    if (n && sideSel.size === 1) opt(menu, T`名前を変更`, () => { hidePop(); nameItem(n); }, { hint: "F2" });
    if (n && n.dataset.rel && sideSel.size === 1) opt(menu, T`複製`, () => { hidePop(); dupScript(n.dataset.rel); });
    opt(menu, T`新しい台本`, () => { hidePop(); newScript(dir); });
    opt(menu, T`新しいフォルダ`, () => { hidePop(); newFolder(dir); });
    if (n) {
      sep(menu);
      opt(menu, sideSel.size > 1 ? T`${sideSel.size} 個を削除` : T`削除`, () => { hidePop(); trashSel(); }, { cls: "red", hint: MAC ? "Cmd+Delete" : "Del" });
    }
  }, { gap: 0 });
}
$("side").addEventListener("contextmenu", e => {
  if (document.body.classList.contains("narrow")) return;
  const n = e.target.closest("#scripts .item");
  if (n) { sideMenu(e, n); return; }
  if (!e.target.closest("input, .top, #results") && e.clientY >= $("scripts").getBoundingClientRect().top) sideMenu(e, null);
});
// Pressed anywhere else (not a menu of the sidebar's): the sidebar's choice is let go.
document.addEventListener("pointerdown", e => {
  sideActive = !!e.target.closest("#side");
  // Going to another page from the sidebar (設定, ペルソナ) lets it go too: it is no longer what is shown.
  const away = !!e.target.closest("#to-settings, #nav-people");
  if ((!sideActive || away) && sideSel.size && !e.target.closest(".menu, #pop, #notice")) { sideSel = new Set(); paintScripts(); }
}, true);
// The hand last in the sidebar: Delete and F2 are for its choice, even when the script just opened
// has put its caret in its first line (the hand has not gone there).
window.addEventListener("keydown", e => {
  // Written on: the hand is in the text now, and Delete is for its letters.
  // A Mac's delete key is a Backspace, which is for letters; with Cmd it is the Finder's own way to the trash.
  const del = e.key === "Delete" || (MAC && e.metaKey && e.key === "Backspace");
  if (!del && !["F2", "Escape", "Meta"].includes(e.key) && !e.target.closest("#side")) sideActive = false;
  if (!sideActive || e.target.closest("input, textarea, .naming") || e.isComposing) return;
  if (del && sideSel.size) { e.preventDefault(); e.stopImmediatePropagation(); trashSel(); }
  else if (e.key === "F2" && sideSel.size === 1) {
    e.preventDefault(); e.stopImmediatePropagation();
    const k = [...sideSel][0];
    const n = $("scripts").querySelector(k.startsWith("f:") ? `.item[data-rel="${CSS.escape(k.slice(2))}"]` : `.item[data-dir="${CSS.escape(k.slice(2))}"]`);
    if (n) nameItem(n);
  } else if (e.key === "Escape" && sideSel.size) { sideSel = new Set(); paintScripts(); }
}, true);

// The first key of a conversion is not told above.
document.addEventListener("beforeinput", e => { if (!e.target.closest("#side")) sideActive = false; }, true);

// ---------- the sidebar's items, by hand ----------
// Pressed and dragged, the chosen items (or the one pressed) are lifted out, and the others make
// room where they would go: between two scripts, that place (in that folder); over a folder, into
// it; over the 台本 heading, the top level. Dragged from where there is no item, a box chooses.
let sideMoved = false;
const sideSlot = el("div", "item slot");
// Everything in the list slides to where it now is from where it was (the room opening, closing).
function slide(change) {
  const items = [...$("scripts").children];
  const before = new Map(items.map(n => [n, n.getBoundingClientRect().top]));
  change();
  for (const n of items) {
    if (!n.isConnected || n === sideSlot || !before.has(n)) continue;
    const dy = before.get(n) - n.getBoundingClientRect().top;
    if (!dy) continue;
    n.style.transition = "none";
    n.style.transform = `translateY(${dy}px)`;
    requestAnimationFrame(() => { n.style.transition = "transform 160ms cubic-bezier(.2,.8,.2,1)"; n.style.transform = ""; });
  }
}
function clearInto() { $("side").querySelectorAll(".drop-into").forEach(n => n.classList.remove("drop-into")); }
let lastTarget = null;
function sideTarget(x, y, moving) {
  const hit = document.elementFromPoint(x, y);
  if (hit && hit.closest(".item.slot")) return lastTarget;
  const it = hit && hit.closest("#scripts .item");
  const sec = hit && hit.closest("#scripts-head");
  clearInto();
  if (it && it.dataset.dir !== undefined) {
    if (moving.some(k => k === `d:${it.dataset.dir}` || it.dataset.dir.startsWith(k.slice(2) + "/"))) return (lastTarget = null);
    // The room stays where it is: closing it would move the folder from under the hand.
    it.classList.add("drop-into");
    return (lastTarget = { dir: it.dataset.dir, before: null });
  }
  if (it && it.dataset.rel) {
    const r = it.getBoundingClientRect();
    const below = y > r.top + r.height / 2;
    const dir = dirOf(it.dataset.rel);
    const list = filesIn(dir).filter(f => !moving.includes(`f:${f}`));
    const k = list.indexOf(it.dataset.rel) + (below ? 1 : 0);
    const before = list[k] || null;
    const ref = below ? it.nextElementSibling : it;
    sideSlot.style.paddingLeft = it.style.paddingLeft;
    if (ref !== sideSlot && (below ? it.nextElementSibling : it.previousElementSibling) !== sideSlot) slide(() => $("scripts").insertBefore(sideSlot, ref));
    return (lastTarget = { dir, before });
  }
  if (sec) { sec.classList.add("drop-into"); return (lastTarget = { dir: "", before: null }); }
  return lastTarget;
}
async function sideDrop(moving, t) {
  const dir = t.dir;
  const files = moving.filter(k => k.startsWith("f:")).map(k => k.slice(2));
  const folders = moving.filter(k => k.startsWith("d:")).map(k => k.slice(2));
  const inDir = filesIn(dir).filter(f => !files.includes(f));
  const k = t.before ? inDir.indexOf(t.before) : inDir.length;
  const names = [...inDir.slice(0, k), ...files, ...inDir.slice(k)].map(baseOf);
  const away = files.filter(f => dirOf(f) !== dir);
  const awayDirs = folders.filter(d => dirOf(d) !== dir);
  // Shown where it goes at once; the server is told after.
  scriptOrder = { ...scriptOrder, [dir]: names };
  if (away.length) {
    scriptList = scriptList.map(f => away.includes(f) ? (dir ? `${dir}/${baseOf(f)}` : baseOf(f)) : f);
    if (away.includes(currentRel)) currentRel = dir ? `${dir}/${baseOf(currentRel)}` : baseOf(currentRel);
  }
  if (dir) { openDirs.add(dir); saveOpenDirs(); }
  sideSel = new Set(files.map(f => `f:${dir ? `${dir}/${baseOf(f)}` : baseOf(f)}`));
  scriptsKey = ""; paintScripts();
  if (away.length || awayDirs.length) {
    for (const r of rows) commitRow(r);
    await saving;
  }
  if (away.length) {
    const r = await send("POST", "/api/scripts/move", { items: away, to: dir });
    if (!r.ok) flash(await said(r), 5000);
  }
  for (const d of awayDirs) {
    const r = await send("POST", "/api/folders/move", { from: d, to: dir });
    if (!r.ok) flash(await said(r), 5000);
  }
  await api("PUT", "/api/order", { dir, names });
  await loadScripts();
  if (folderPage !== null) paintFolder();
}
$("side").addEventListener("pointerdown", e => {
  // On a Mac, Ctrl with a press is the right button: the menu comes.
  if (e.button !== 0 || (MAC && e.ctrlKey) || document.body.classList.contains("narrow") || document.body.classList.contains("searching")) return;
  if (e.target.closest(".naming")) return;
  const it = e.target.closest("#scripts .item");
  const sx = e.clientX, sy = e.clientY;
  sideMoved = false;
  if (it) {
    if (e.target.closest(".caret") && it.dataset.dir !== undefined) { e.preventDefault(); toggleDir(it.dataset.dir); return; }
    const k = keyOf(it);
    let moving = null, floater = null, dy0 = 0, fx = 0;
    const list = $("scripts");
    const move = ev => {
      if (!moving) {
        moving = sideSel.has(k) ? [...sideSel] : [k];
        sideMoved = true;
        document.body.classList.add("side-dragging");
        // The row itself is picked up: a copy of it, raised, goes with the hand; where it was, a room
        // of its size is left, so at the lift nothing else moves.
        const r0 = it.getBoundingClientRect();
        dy0 = sy - r0.top; fx = r0.left;
        floater = it.cloneNode(true);
        floater.classList.add("floating");
        floater.classList.remove("drop-into");
        Object.assign(floater.style, { left: `${r0.left}px`, top: `${r0.top}px`, width: `${r0.width}px` });
        if (moving.length > 1) floater.appendChild(el("span", "count", `+${moving.length - 1}`));
        document.body.appendChild(floater);
        sideSlot.style.paddingLeft = it.style.paddingLeft;
        list.insertBefore(sideSlot, it);
        it.classList.add("lifted");
        if (it.dataset.rel) {
          const dir = dirOf(it.dataset.rel), rest = filesIn(dir).filter(f => !moving.includes(`f:${f}`));
          const after = filesIn(dir).slice(filesIn(dir).indexOf(it.dataset.rel) + 1).find(f => rest.includes(f)) || null;
          lastTarget = { dir, before: after };
        } else lastTarget = null;
        // The others chosen with it (and what is in a folder taken) leave their places too.
        const under = n => moving.some(m => m.startsWith("d:") && ((n.dataset.rel && n.dataset.rel.startsWith(m.slice(2) + "/")) || (n.dataset.dir && n.dataset.dir.startsWith(m.slice(2) + "/"))));
        slide(() => { for (const n of list.querySelectorAll(".item:not(.slot)")) if (n !== it && (moving.includes(keyOf(n)) || under(n))) n.classList.add("lifted"); });
      }
      const lr = list.getBoundingClientRect();
      const top = Math.max(lr.top - 30, Math.min(lr.bottom, ev.clientY - dy0));
      floater.style.top = `${top}px`;
      sideTarget(fx + 40, top + dy0, moving);
      floater.classList.toggle("into", !!(list.querySelector(".item.drop-into") || $("scripts-head").classList.contains("drop-into")));
    };
    // Let go: the raised row settles into its room (or into the folder it is over), then the list
    // is drawn as it now is, which puts it in the same place.
    const settle = (to, into) => new Promise(res => {
      if (!to) { res(); return; }
      floater.style.transition = "top 150ms cubic-bezier(.2,.8,.2,1), opacity 150ms ease, transform 150ms ease";
      floater.style.top = `${to.top}px`;
      if (into) { floater.style.opacity = "0"; floater.style.transform = "scale(.96)"; }
      setTimeout(res, 150);
    });
    const drop = async t => {
      const into = list.querySelector(".item.drop-into") || $("scripts-head").classList.contains("drop-into") && $("scripts-head");
      await settle(into ? into.getBoundingClientRect() : sideSlot.isConnected ? sideSlot.getBoundingClientRect() : null, !!into);
      document.body.classList.remove("side-dragging");
      clearInto();
      floater.remove();
      sideSlot.remove();
      list.querySelectorAll(".lifted").forEach(n => n.classList.remove("lifted"));
      if (t) sideDrop(moving, t); else { scriptsKey = ""; paintScripts(); }
      setTimeout(() => { sideMoved = false; }, 0);
    };
    hold(e, { slack: 5, move, press: ev => pressItem(it, ev), drop: () => { drop(lastTarget); }, lost: () => { if (moving) drop(null); } });
    return;
  }
  // From where there is no item, under the 台本 heading: a box.
  if (e.target.closest(".item, button, input, a, label, .sec, #side-grip, .top")) return;
  if (sy < $("scripts").getBoundingClientRect().top) return;
  let band = null;
  const add = e.ctrlKey || e.metaKey || e.shiftKey, before = new Set(sideSel);
  const move = ev => {
    if (!band) { band = el("div", "side-band"); document.body.appendChild(band); }
    const a = Math.min(sx, ev.clientX), b = Math.max(sx, ev.clientX), tp = Math.min(sy, ev.clientY), u = Math.max(sy, ev.clientY);
    Object.assign(band.style, { left: `${a}px`, top: `${tp}px`, width: `${b - a}px`, height: `${u - tp}px` });
    const next = new Set(add ? before : []);
    for (const n of $("scripts").querySelectorAll(".item")) {
      const r = n.getBoundingClientRect();
      if (r.top < u && r.bottom > tp) next.add(keyOf(n));
      n.classList.toggle("sel", next.has(keyOf(n)));
    }
    sideSel = next;
  };
  hold(e, { slack: 4, move, done: () => {
    if (band) band.remove();
    else if (sideSel.size) sideSel = new Set();
    scriptsKey = ""; paintScripts();
  } });
});
$("scripts").addEventListener("dblclick", e => { const n = e.target.closest(".item.folder"); if (n && !e.target.closest(".caret")) toggleDir(n.dataset.dir); });

// ---------- a folder's page ----------
// A folder pressed in the sidebar: what is in it, as on the personas' page, with a place to make
// a new script or folder in it. The top level (台本) has one too.
function paintFolder() {
  if (folderPage === null) return;
  const dir = folderPage;
  $("fp-name").textContent = dir ? baseOf(dir) : T`台本`;
  $("fp-path").textContent = dir && dir.includes("/") ? dirOf(dir).replace(/\//g, " / ") : "";
  const g = $("fp-grid");
  const subs = dirsIn(dir), files = filesIn(dir);
  if (folderLook.sort === "name") files.sort(byName);
  if (folderLook.sort === "changed") files.sort((a, b) => (scriptTimes[b] || 0) - (scriptTimes[a] || 0));
  $("fp-count").textContent = [subs.length ? T`フォルダ ${subs.length}` : "", files.length ? T`台本 ${files.length}` : ""].filter(Boolean).join(" ・ ");
  const within = d => scriptList.filter(f => f.startsWith(`${d}/`)).length;
  // Not under the hand: a tile made again between a press and its end swallows the press.
  redrawn(g, [dir, subs.map(d => [d, within(d)]), files.map(f => [f, dayOf(scriptTimes[f])])], () => folderTiles(dir, subs, files, within));
}
function folderTiles(dir, subs, files, within) {
  const g = [];
  for (const d of subs) {
    const t = el("button", "tile ftile");
    t.innerHTML = `<span class="pic">${svg("folder", "ic fbig dir")}</span><span class="t-name"></span>`;
    t.querySelector(".t-name").textContent = baseOf(d);
    const n = within(d);
    t.appendChild(el("span", "t-sub", n ? T`台本 ${n}` : T`空`));
    t.onclick = () => { location.hash = `#/folder/${encodeURIComponent(d)}`; };
    g.push(t);
  }
  for (const f of files) {
    const t = el("button", "tile ftile file");
    t.innerHTML = `<span class="pic">${svg("file", "ic fbig")}</span><span class="t-name"></span>`;
    t.querySelector(".t-name").textContent = stemOf(f);
    t.appendChild(el("span", "t-when", dayOf(scriptTimes[f])));
    t.onclick = () => { if (f !== currentRel) openScript(f); else location.hash = "#/"; };
    g.push(t);
  }
  const ns = el("button", "tile ftile add");
  ns.innerHTML = `<span class="pic">${svg("file-add", "ic")}</span><span class="t-name">${T`新しい台本`}</span>`;
  ns.onclick = () => newScript(dir);
  const nf = el("button", "tile ftile add");
  nf.innerHTML = `<span class="pic">${svg("folder-add", "ic")}</span><span class="t-name">${T`新しいフォルダ`}</span>`;
  nf.onclick = () => newFolder(dir);
  return [...g, ns, nf];
}
// Another script opened in place: what is being written is saved first, the old script stays on
// the screen until the new one is in, and then everything that belonged to the old one (its
// history, its choices, its playing) is let go. The page is not loaded again, so nothing blinks.
let entering = 0;
async function openScript(name, sample = false, line = null) {
  const was = currentRel;
  // The sidebar's choice is the script opened, or nothing: Delete is never for one out of sight.
  if ([...sideSel].some(k => k !== `f:${name}` && k !== `f:${name}.txt`)) sideSel = new Set();
  if (!sample) { currentRel = name; openDirsOf(name); paintScripts(); }
  for (const r of rows) commitRow(r);
  if (view === "text") await savePlain();
  await tlQueue;
  await saving;
  // What is on the screen is not in the file yet: the script stays, and the notice says why.
  if (unsent) { currentRel = was; paintScripts(); return; }
  entering++;
  try {
    const r = await send("POST", "/api/scripts", { name, sample });
    if (!r.ok) { currentRel = was; paintScripts(); flash(await said(r)); return; }
    await enterScript(line);
  } finally { entering--; }
}
function resetScriptScope() {
  stopAll();
  hidePop(); closeSelbar(); hidePlus(); acHide();
  rowPick = null; rowbar.hidden = true; selTarget = null;
  undoStack.length = 0; redoStack.length = 0;
  tlSel = new Set(); timelineKey = ""; scriptsKey = "";
  tlTime = 0; tlHandMoved = false;
  rows = [];
}
async function enterScript(line = null, go = true) {
  entering++;
  try { await enterNow(line, go); } finally { entering--; }
}
async function enterNow(line, go) {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  // Opened by someone else while a line was being written here: it goes into its own script first.
  for (const r of rows) commitRow(r);
  if (view === "text") savePlain();
  await tlQueue;
  await saving;
  if (unsent) return;
  const s = await getJson("/api/state");
  // From here to the end nothing is waited for, so the old script and the new one never share a frame.
  resetScriptScope();
  connectEvents();
  if (go && location.hash !== "#/") history.pushState(null, "", "#/");
  if (go) route();
  refresh(true, s);
  if (view === "text") { setPlain(); paintPlain(); }
  editor.scrollTop = 0; $("tl-scroll").scrollLeft = 0; plainWrap.scrollTop = 0;
  paintPlayhead();
  loadScripts();
  if (line !== null) jumpTo(line);
  else if (view === "rich" && rows[0]) placeHead(rows[0]);
  else if (view === "text") plain.focus({ preventScroll: true });
}
// A new script starts untitled, without asking where: in the open script's folder; name it from the title.

// ---------- search: script names and lines, and personas ----------
let searchTimer = null;
$("search").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 180); });
$("search").addEventListener("keydown", e => {
  if (e.key === "Escape") { $("search").value = ""; runSearch(); $("search").blur(); }
  if (e.key === "Enter" && !e.isComposing) { const first = $("results").querySelector(".item"); if (first) first.click(); }
});
async function runSearch() {
  const q = $("search").value.trim();
  document.body.classList.toggle("searching", !!q);
  const box = $("results");
  box.textContent = "";
  if (!q) return;
  const ql = q.toLowerCase();
  const people = (state ? state.personas : []).filter(p => p.name.toLowerCase().includes(ql));
  const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
  if ($("search").value.trim() !== q) return;
  const hits = r.ok ? await r.json() : [];
  const sec = t => box.appendChild(Object.assign(el("div", "sec"), { innerHTML: `<span class="name">${esc(t)}</span>` }));
  if (people.length) {
    sec(T`ペルソナ`);
    for (const p of people) {
      const a = el("a", "item");
      a.href = personPage(p.name);
      a.appendChild(avatar(p.name));
      a.appendChild(el("span", "name", p.name));
      box.appendChild(a);
    }
  }
  sec(hits.length ? T`台本` : T`台本には見つかりません`);
  for (const h of hits) {
    const a = el("a", "item hit");
    a.href = "#/";
    a.innerHTML = svg("file");
    a.appendChild(el("span", "name", stemOf(h.path)));
    if (h.line !== null) a.appendChild(el("span", "snip", h.text.replace(/^[@＠]\S+\s*/, "")));
    a.onclick = e => {
      e.preventDefault();
      if (h.path === currentRel) { location.hash = "#/"; if (h.line !== null) jumpTo(h.line); }
      else openScript(h.path, false, h.line);
    };
    box.appendChild(a);
  }
}
function jumpTo(line) {
  const row = rows[line];
  if (!row) return;
  row.el.scrollIntoView({ block: "center" });
  placeCaret(row.el.querySelector(".text"), 1e9);
}

// ---------- sidebar folded to a narrow column of icons ----------
function setNarrow(on) {
  document.body.classList.toggle("narrow", on);
  $("fold").dataset.tip = on ? T`サイドバーを開く` : T`サイドバーを閉じる`;
  $("fold").setAttribute("aria-label", $("fold").dataset.tip);
  localStorage.setItem("cue.narrow", on ? "1" : "");
  requestAnimationFrame(() => { paintMarks(); paintTimeline(); });
}
// One button, in the same top row whether the sidebar is open or folded.
// The cat of the tab's icon, drawn once for both.
$("cat").src = document.querySelector("link[rel=icon]").href;
$("fold").onclick = () => setNarrow(!document.body.classList.contains("narrow"));
// Drag the edge to change the width; double-click for the usual width.
const SIDE_W = 200;
function setSideWidth(w) {
  w = Math.round(Math.max(160, Math.min(420, w)));
  document.body.style.setProperty("--side-w", `${w}px`);
  return w;
}
setSideWidth(Number(localStorage.getItem("cue.sideWidth")) || SIDE_W);
$("side-grip").addEventListener("mousedown", e => {
  if (e.button !== 0) return;
  const grip = $("side-grip");
  grip.classList.add("held");
  document.body.style.cursor = "col-resize";
  hold(e, {
    move: ev => { localStorage.setItem("cue.sideWidth", String(setSideWidth(ev.clientX))); },
    done: () => {
      grip.classList.remove("held");
      document.body.style.cursor = "";
      paintMarks();
      paintTimeline();
    } });
});
$("side-grip").addEventListener("dblclick", () => { setSideWidth(SIDE_W); localStorage.removeItem("cue.sideWidth"); paintMarks(); paintTimeline(); });
$("search-ico").onclick = () => { setNarrow(false); $("search").focus(); };
$("nav-scripts").onclick = () => setNarrow(false);
setNarrow(!!localStorage.getItem("cue.narrow"));
window.addEventListener("focus", loadScripts);

// A field and a ✓ beside it: what is written goes in with a press of the ✓, or with Enter.
function withOk(inp, fn, title = T`決定`) {
  const row = el("div", "okrow");
  inp.replaceWith(row);
  const ok = el("button", "okbtn");
  ok.innerHTML = svg("check");
  ok.title = title;
  ok.onmousedown = e => e.preventDefault();
  ok.onclick = () => fn();
  row.append(inp, ok);
  inp.addEventListener("keydown", e => {
    if (e.isComposing || e.key !== "Enter") return;
    e.preventDefault();
    fn();
  });
  return row;
}
// The title is renamed where it stands: the pencil beside it (or a double click) makes it editable,
// Enter or leaving it keeps the new name, Esc puts the old one back. The script's name in the
// sidebar and the tab follow each letter typed. The takes move with the script.
{
  const t = $("title");
  let old = null;
  const shown = name => {
    const cur = document.querySelector("#scripts .item.current .name");
    if (cur) cur.textContent = name;
    document.title = `${name} — 321CUE`;
  };
  const start = () => {
    if (old !== null) return;
    old = t.textContent;
    t.parentElement.classList.add("editing");
    t.contentEditable = "plaintext-only";
    t.focus();
    const r = document.createRange();
    r.selectNodeContents(t);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  };
  t.ondblclick = start;
  $("title-edit").onmousedown = e => e.preventDefault();
  $("title-edit").onclick = start;
  t.addEventListener("input", () => { if (old !== null) shown(t.textContent.trim() || old); });
  const done = async keep => {
    if (old === null) return;
    const was = old;
    old = null;
    t.removeAttribute("contenteditable");
    t.parentElement.classList.remove("editing");
    const name = t.textContent.trim();
    const back = () => { t.textContent = was; shown(was); };
    if (!keep || !name || name === was) { back(); return; }
    await saving;
    entering++;
    try {
      const r = await send("POST", "/api/scripts/rename", { name });
      if (!r.ok) { flash(await said(r)); back(); return; }
      // It keeps its place in the sidebar under the new name.
      const dir = dirOf(currentRel), o = scriptOrder[dir];
      if (o && o.includes(`${was}.txt`)) await api("PUT", "/api/order", { dir, names: o.map(n => n === `${was}.txt` ? `${name}.txt` : n) });
      await enterScript();
    } finally { entering--; }
  };
  t.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); t.blur(); }
    if (e.key === "Escape") { e.preventDefault(); done(false); t.blur(); }
  });
  t.addEventListener("blur", () => done(true));
}

// Made at once under a name to change, and opened with the name ready to be written over.
async function newPerson() {
  const taken = new Set((state ? state.personas : []).map(p => p.name));
  let name = T`新しいペルソナ${""}`;   // no space in it: a script could not have it after @
  for (let k = 2; taken.has(name); k++) name = T`新しいペルソナ${k}`;
  if (!await api("POST", "/api/personas", { name })) return;
  await refresh(false);
  nameOnOpen = name;
  location.hash = personPage(name);
}
let nameOnOpen = null;
function askNewPerson(anchor, thenUse) {
  showPop(anchor, pop => {
    pop.innerHTML = `<div class="cap">${T`新しいペルソナの名前`}</div><input placeholder="${T`例：あいこ`}">`;
    const inp = pop.querySelector("input");
    withOk(inp, async () => {
      const name = inp.value.trim();
      if (!name) return;
      if (!await api("POST", "/api/personas", { name })) return;
      hidePop();
      await refresh(false);
      if (thenUse) thenUse(name);
      else location.hash = personPage(name);
    });
    // Only now: the field is moved into its row above, and moving it lets the caret go.
    inp.focus();
  });
}

