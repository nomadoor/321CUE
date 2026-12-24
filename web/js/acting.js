// ---------- selection menu: [演技] [読み] over the selected characters ----------
const selbar = $("selbar");
selbar.addEventListener("mousedown", e => { if (!e.target.closest("input")) e.preventDefault(); });
let selTarget = null;   // {row, start, end, rect}
function selectionIn(text) {
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) return null;
  const r = s.getRangeAt(0);
  if (!text.contains(r.startContainer) || !text.contains(r.endContainer)) return null;
  const a = r.cloneRange(); a.selectNodeContents(text); a.setEnd(r.startContainer, r.startOffset);
  const start = a.toString().length;
  return { start, end: start + r.toString().length, rect: r.getBoundingClientRect() };
}
// What the chosen characters [start, end) of a line's text (as typed) can take. Only spoken words
// can: not an acting word, a bracket, a point or a reading. Acting goes on words outside any range
// (ranges do not nest) and around whole readings; a reading goes on words with none yet.
function canTake(body, start, end) {
  const no = { acting: false, reading: false, why: T`セリフの文字だけを選んでください` };
  let inRange = false, readings = [];
  if (start < headLen(body)) return { ...no, why: T`セリフの文字を選んでください` };
  const ps = pieces(body);
  const q = ps.find(q => q.t === "range" && start >= q.to && end <= q.to + q.wl);
  if (q) { inRange = true; readings = q.words.filter(r => r.t === "reading"); }
  else if (ps.some(q => (q.t === "range" || q.t === "point") && start < q.o + q.len && end > q.o)) return no;
  else readings = ps.filter(r => r.t === "reading");
  let cut = false, over = false;
  for (const r of readings) {
    const a = r.o, b = r.o + r.len;
    if (start < b && end > a) over = true;
    if ((start > a && start < b) || (end > a && end < b)) cut = true;
  }
  return {
    acting: !inRange && !cut,
    reading: !over,
    why: inRange ? T`演技は重ねて付けられません。変更するには、付いている演技を押してください` : cut ? T`読みの付いた言葉は、全体を選んでください` : over ? T`すでに読みが付いています` : "",
  };
}

// ⊕ after the last letter of a dialogue line being typed in, when the caret stands there (never in
// the middle of the words, where it would sit on them): pressed, the window of sounds opens, and the
// one chosen goes in at the caret as (あくび). It fades in once the hand rests, and is gone at once
// when a key is pressed.
const plus = el("button", "plus");
plus.innerHTML = svg("plus");
plus.title = T`ここに音（笑い・ため息・あくびなど）を入れる`;
plus.hidden = true;
document.body.appendChild(plus);
plus.addEventListener("mousedown", e => e.preventDefault());
let plusAt = null, plusTimer = 0;
function hidePlus() { clearTimeout(plusTimer); plus.classList.remove("on"); plus.hidden = true; plusAt = null; }
function paintPlus(row) {
  const t = row && row.el.querySelector(".text");
  const s = getSelection();
  if (!t || !s.rangeCount || !s.isCollapsed || document.activeElement !== t || t.dataset.rendered || parseRaw(readRow(row)).kind !== "dialogue") { hidePlus(); return; }
  const at = caretOffset(t);
  if (at !== t.textContent.length || !t.textContent.slice(headLen(t.textContent)).trim()) { hidePlus(); return; }
  if (plusAt && plusAt.row === row && plusAt.at === at && !plus.hidden) return;
  hidePlus();
  const r = s.getRangeAt(0).getClientRects()[0] || t.getBoundingClientRect();
  plus.style.left = `${r.right + 8}px`;
  plus.style.top = `${r.top + r.height / 2 - 11}px`;
  plusAt = { row, at };
  plusTimer = setTimeout(() => { plus.hidden = false; requestAnimationFrame(() => plus.classList.add("on")); }, 450);
}
plus.addEventListener("click", () => {
  if (!plusAt) return;
  const { row, at } = plusAt;
  const rect = plus.getBoundingClientRect();
  hidePlus();
  selTarget = { row, start: at, end: at, rect, collapse: true };
  selbar.textContent = "";
  selbar.className = "asking picker";
  selbar.anchor = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  candidatePicker(selbar, "sound", T`音`, c => editSel((a, x, b) => [`${a}(${escWords(c.label)})${b}`, a.length + escWords(c.label).length + 2]));
});
editor.addEventListener("scroll", hidePlus, true);
// Any press anywhere but on it puts it away (a press in the words shows it again if the caret ends
// up at the end of the line); so does leaving the line or the window.
document.addEventListener("mousedown", e => { if (e.target !== plus && !plus.contains(e.target)) hidePlus(); }, true);
document.addEventListener("pointerdown", e => { if (e.target !== plus && !plus.contains(e.target)) hidePlus(); }, true);
editor.addEventListener("focusout", () => setTimeout(() => { if (!editor.contains(document.activeElement)) hidePlus(); }, 0));
addEventListener("blur", hidePlus);
// A press that leaves the caret where it was changes no selection: the plus is looked at again
// once the hand is up, so it comes back when the caret is still at the end of the line.
document.addEventListener("mouseup", () => setTimeout(() => {
  if (selbar.classList.contains("asking") || selbar.contains(document.activeElement)) return;
  paintPlus(rows.find(r => r.el.classList.contains("focus")));
}, 0));

// ---------- typing a mark ----------
// In a dialogue line being typed in, a mark's opening writes its whole shape: [ writes [](), the caret
// between [ and ] for the words. ] there steps over ]( into the acting's parens, and with the caret
// there the window of actings opens. A ( standing alone writes () and opens the window of sounds.
// 「 counts as [ (and 」 as ]) when the setting says so, as （ counts as (; what is written is always [ ] ( ).
function typedMark(row) {
  const t = row.el.querySelector(".text");
  const s = getSelection();
  if (t.dataset.rendered || document.activeElement !== t || !s.rangeCount || !s.isCollapsed) return;
  if (parseRaw(readRow(row)).kind !== "dialogue") return;
  const body = t.textContent, at = caretOffset(t), ch = body[at - 1];
  if (!ch || body[at - 2] === "\\") return;
  const set = (next, caret) => { t.textContent = next; placeCaret(t, caret); row.dirty = true; };
  // `(` right after the name, or at the head of the words of a line with no acting yet: the line's
  // own acting, asked in its window.
  const without = body.slice(0, at - 1) + body.slice(at);
  if (OPEN(ch) && at === 1 && !parseRaw(row.raw).acting) {
    set(without, 0);
    const lab = row.el.querySelector(":scope > .lineact > .in");
    const r = (lab || t).getBoundingClientRect();
    lineActingPicker(row, { left: r.left, right: r.left + 1, top: r.top, bottom: r.bottom }, true, 0);
    return;
  }
  // In the name or the acting: letters, no marks.
  if (at <= headLen(body)) return;
  // Typed before words, it is the head of a range around them: it stays alone, as typed.
  if (isOpenKey(ch) && (at >= body.length || SPACE(body[at]))) { set(`${body.slice(0, at - 1)}[]()${body.slice(at)}`, at); return; }
  if (isCloseKey(ch) && body[at] === "]" && OPEN(body[at + 1])) { set(body.slice(0, at - 1) + body.slice(at), at + 1); return; }
  if (OPEN(ch) && !CLOSE(body[at])) {
    set(`${body.slice(0, at - 1)}()${body.slice(at)}`, at);
  }
}
// Backspace right after the opening of an empty mark takes the whole empty mark: [|]() or (|).
function pairBack(row) {
  const t = row.el.querySelector(".text");
  const s = getSelection();
  if (t.dataset.rendered || !s.rangeCount || !s.isCollapsed) return false;
  const body = t.textContent, at = caretOffset(t);
  let a = -1, b = -1;
  if (body[at - 1] === "[" && body[at] === "]" && OPEN(body[at + 1]) && CLOSE(body[at + 2])) { a = at - 1; b = at + 3; }
  else if (OPEN(body[at - 1]) && CLOSE(body[at])) {
    a = at - 1; b = at + 1;
    if (body[a - 1] === "]" && body[a - 2] === "[") a -= 2;
    else if (body[a - 1] === "]") {
      // [words]() with its acting emptied: the words stay, without their brackets.
      let i = a - 2;
      while (i >= 0 && !(body[i] === "[" && body[i - 1] !== "\\" && closingAt(body, i) === a - 1)) i--;
      if (i >= 0) {
        t.textContent = body.slice(0, i) + body.slice(i + 1, a - 1) + body.slice(b);
        placeCaret(t, a - 2);
        row.dirty = true;
        idleCommit(row);
        return true;
      }
    }
  }
  if (a < 0) return false;
  t.textContent = body.slice(0, a) + body.slice(b);
  placeCaret(t, a);
  row.dirty = true;
  idleCommit(row);
  return true;
}
function onSelection() {
  if (selbar.contains(document.activeElement) || selbar.classList.contains("asking")) { hidePlus(); return; }
  const row = rows.find(r => r.el.classList.contains("focus"));
  paintPlus(row);
  // A rich line keeps its own choice (afterMove).
  // While the hand is still dragging over a shown line, the window waits for it to let go.
  if (row && row.el.querySelector(".text").pressing) return;
  // On a Mac the words being converted are selected too, by the conversion and not by the hand.
  const sel = !composing && row && parseRaw(readRow(row)).kind === "dialogue" ? selectionIn(row.el.querySelector(".text")) : null;
  if (!sel) { selbar.hidden = true; selTarget = null; return; }
  paintSelbar(row, sel);
}
function paintSelbar(row, sel) {
  selTarget = { row, ...sel };
  selbar.className = "";
  selbar.textContent = "";
  const ok = canTake(srcBody(row), sel.start, sel.end);
  const btn = (label, title, fn, can) => {
    const b = el("button", "", label);
    b.title = can ? title : ok.why;
    b.disabled = !can;
    if (can) b.onclick = fn;
    selbar.appendChild(b);
  };
  btn(T`演技`, T`選んだ範囲に演技を付ける（[範囲](演技)）。行をすべて選ぶと、行全体の演技になります`, askActing, ok.acting);
  btn(T`読み`, T`選んだ文字に読みを付ける（[漢字 =よみ]）`, askReading, ok.reading);
  selbar.hidden = false;
  selbar.anchor = { left: sel.rect.left, right: sel.rect.right, top: sel.rect.top, bottom: sel.rect.bottom };
  placeSelbar();
}

// The chosen characters stay marked while the window has the keyboard, without touching the text.
function rangeAt(text, start, end) {
  const r = document.createRange();
  const walk = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  let pos = 0, n, setStart = false;
  while ((n = walk.nextNode())) {
    const len = n.data.length;
    if (!setStart && start <= pos + len) { r.setStart(n, start - pos); setStart = true; }
    if (setStart && end <= pos + len) { r.setEnd(n, end - pos); return r; }
    pos += len;
  }
  return setStart ? r : null;
}
function markSelection(t) {
  if (!window.CSS || !CSS.highlights || !t || t.start === t.end) return;
  const r = rangeAt(t.row.el.querySelector(".text"), t.start, t.end);
  if (r) CSS.highlights.set("cue-sel", new Highlight(r));
}
function unmarkSelection() { if (window.CSS && CSS.highlights) CSS.highlights.delete("cue-sel"); }

function editSel(fn, stayShown) {
  const t = selTarget;
  if (!t) return;
  const text = t.row.el.querySelector(".text");
  const body = srcBody(t.row);
  const [next, caret] = fn(body.slice(0, t.start), body.slice(t.start, t.end), body.slice(t.end));
  // Changed from its label: the line was not being edited, and is drawn again as it is shown.
  if (stayShown && document.activeElement !== text) {
    const p = parseRaw(t.row.raw);
    t.row.raw = rawFrom(p.kind, p.speaker, next, p.acting);
    t.row.dirty = false;
    closeSelbar(true);
    const i = rows.indexOf(t.row);
    if (i >= 0) paintRow(i);
    save();
    return;
  }
  delete text.dataset.rendered;
  text.textContent = next;
  if (stayShown) { t.row.dirty = true; closeSelbar(); return; }
  text.focus();
  t.row.dirty = true;
  closeSelbar();
  commitRow(t.row);
  placeCaret(text, caret);
}
// Closing gives the line back. The line stayed as it was (source, marked) while the window was open;
// if the keyboard does not go back to it, it now shows acting and readings again.
function closeSelbar(keepLine) {
  const row = selTarget && selTarget.row;
  selbar.hidden = true; selbar.className = ""; selTarget = null; selbar.anchor = null;
  unmarkSelection();
  // The window of a range being made closed without a name: the brackets go, the words stay.
  if (row && !keepLine && !row.el.contains(document.activeElement)) {
    row.el.classList.remove("focus");
    commitRow(row);
    const i = rows.indexOf(row);
    if (i >= 0) paintRow(i);
    paintNote();
  }
}
// Esc: back to the line with the same characters chosen.
function backToLine() {
  const t = selTarget;
  closeSelbar(true);
  if (!t) return;
  const text = t.row.el.querySelector(".text");
  text.focus();
  const r = rangeAt(text, t.collapse ? t.end : t.start, t.end);
  if (r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
}
// Centred over the chosen words, a little above them if it fits, else below; never over them. It is
// placed once, when it opens: typing in it changes what is inside, not where it is or how big.
function placeSelbar() {
  const r = selbar.anchor;
  if (!r || selbar.hidden) return;
  const gap = 12, edge = 8;
  const above = r.top - gap - edge, below = window.innerHeight - r.bottom - gap - edge;
  const body = selbar.querySelector(".pk-body");
  if (body) {
    body.style.maxHeight = "";
    const rest = selbar.offsetHeight - body.offsetHeight;
    body.style.maxHeight = `${Math.max(80, Math.min(body.scrollHeight, 200, Math.max(above, below) - rest))}px`;
  }
  const h = selbar.offsetHeight, w = selbar.offsetWidth;
  // The small bar of buttons sits over the chosen words; a window of candidates opens under them,
  // its left edge at their first letter, so it hides the lines after, not the ones being read.
  let top, left;
  if (body) {
    top = h <= below || below >= above ? r.bottom + gap : r.top - gap - h;
    left = r.left - 8;
  } else {
    top = h <= above ? r.top - gap - h : r.bottom + gap;
    left = (r.left + (r.right ?? r.left)) / 2 - w / 2;
  }
  selbar.style.left = `${Math.max(edge, Math.min(window.innerWidth - w - edge, left))}px`;
  selbar.style.top = `${Math.max(edge, top)}px`;
}

// Colours of the groups: Plutchik's eight basic emotions, in the colours of his wheel, and grey for
// what is not a feeling (plain voice, narration, manner of speaking, body sounds, pauses).
const GROUP_COLORS = {
  joy: ["#FFF1A8", "#6E5A00"], trust: ["#DDF2C4", "#3D6416"], fear: ["#C9EBD3", "#1E6238"], surprise: ["#CDEBF2", "#1C5F70"],
  sadness: ["#D3E0F7", "#284A86"], disgust: ["#E6DAF3", "#553585"], anger: ["#FFD5D0", "#A12A20"], anticipation: ["#FFE1C2", "#93500A"],
  none: ["#EDEDED", "#444444"], nsfw: ["#F7D3E4", "#8E1F55"],
};
const groupColor = g => forTheme(GROUP_COLORS[g] || ["#ECECEC", "#444444"]);
// A group's small dot: the hue of its place on the wheel, strong enough to tell the groups apart at
// a glance, and of one middle lightness, so no group glares and none sinks into the page. The page
// sets only the lightness: a little darker on the light page, a little lighter on the dark one.
const GROUP_HUES = { joy: 95, trust: 130, fear: 160, surprise: 215, sadness: 262, disgust: 305, anger: 27, anticipation: 58, nsfw: 350 };
const groupDot = g => {
  const h = GROUP_HUES[g];
  if (h == null) return isDark() ? "oklch(0.62 0 0)" : "oklch(0.68 0 0)";
  // Yellow reads as olive at the others' lightness, so it alone is lighter.
  const up = g === "joy" ? 0.09 : 0;
  return isDark() ? `oklch(${0.70 + up} 0.14 ${h})` : `oklch(${0.64 + up} 0.16 ${h})`;
};
// One emoji for each group, on the menus' tabs and headings.
const GROUP_EMOJI = { used: "🕘", joy: "😊", trust: "🤝", fear: "😨", surprise: "😲", sadness: "😢", disgust: "😒", anger: "😠", anticipation: "🤩", none: "💬", nsfw: "💋" };
// The actings (or sounds) near `q`, all for "", under the names of the page's language: what is picked
// is written into the script so. The script itself may have either. null: no answer.
async function actingLike(want, q) {
  const pal = await getJson(`/api/acting?want=${want}&q=${encodeURIComponent(q)}`).catch(() => null);
  if (pal && LANG !== "ja") for (const c of pal.items) c.label = c.en;
  return pal;
}
// The whole list of each kind, loaded once, so a window opens at its full size at once.
const palettes = {};
function loadPalette(want) {
  if (!palettes[want]) palettes[want] = actingLike(want, "").then(x => {
    const pal = x || { groups: [], items: [] };
    // Its colour, known at once for what is picked from it (before the server tells).
    for (const c of want === "acting" ? pal.items : []) if (!pickedGroup.has(c.label)) pickedGroup.set(c.label, c.group);
    return pal;
  });
  return palettes[want];
}
loadPalette("acting");
loadPalette("sound");

// How often each entry is used in this script: ranges for acting, points for sounds.
function usedInScript(want, pal) {
  const counts = new Map();
  const conv = (state && state.acting && state.acting[want === "sound" ? "sound" : "acting"]) || {};
  const add = w => {
    w = w.trim().replace(/[。、]$/, "");
    const c = pal.items.find(c => c.label === w) || (conv[w] && pal.items.find(c => c.tag === conv[w].tag));
    if (c) counts.set(c, (counts.get(c) || 0) + 1);
  };
  for (const r of rows) {
    const l = parseRaw(r.raw || "");
    if (l.kind !== "dialogue") continue;
    if (want === "acting" && l.acting) add(l.acting);
    for (const p of pieces(l.body)) {
      if (want === "sound" && p.t === "point") add(p.w);
      if (want === "acting" && p.t === "range") add(p.acting);
    }
  }
  return [...counts].sort((x, y) => y[1] - x[1]);
}

// A list in two columns: what this script uses first, then every entry by group, a small dot of the
// group's colour on each. Typing in the field shows the nearest instead; the window keeps its size.
async function candidatePicker(box, want, cap, onPick, onRemove, current, extra = {}) {
  const pal = await loadPalette(want);
  if (!box.classList.contains("asking")) return;
  // Few words: the field, the tabs, the list. What it is for is told by where it opened.
  const search = el("label", "pk-search");
  search.innerHTML = svg("search");
  search.title = cap;
  const inp = el("input");
  // The field says what the window puts in, so a filler is not taken for an acting.
  inp.placeholder = want === "sound" ? T`フィラー` : extra.alone ? T`セリフの演技` : cap === T`この行全体の演技` ? T`行の演技` : T`範囲の演技`;
  search.appendChild(inp);
  // × empties the field, as in any search box; it is there only while something is written.
  const clear = el("button", "pk-clear");
  clear.innerHTML = svg("x");
  clear.title = T`検索をクリア`;
  clear.hidden = true;
  clear.onmousedown = e => e.preventDefault();
  clear.onclick = () => { inp.value = ""; inp.dispatchEvent(new Event("input")); inp.focus(); };
  inp.addEventListener("input", () => { clear.hidden = !inp.value; });
  search.appendChild(clear);
  const top = el("div", "pk-top");
  top.appendChild(search);
  if (onRemove) {
    const x = el("button", "pk-remove");
    x.innerHTML = svg("trash");
    x.title = want === "sound" ? T`この音を削除` : T`演技を外す（文字は残ります）`;
    x.onmousedown = e => e.preventDefault();
    x.onclick = onRemove;
    top.appendChild(x);
  }
  const bodyEl = el("div", "pk-body");
  box.append(top, bodyEl);
  if (extra.foot) {
    box.append(extra.foot);
    extra.foot.onkeydown = e => { if (e.key === "Escape") { e.preventDefault(); extra.onCancel(); } };
  }
  const typed = () => ({ q: inp.value.trim() });
  const pick = c => onPick(c);
  const freeIn = q => extra.onFree(q);
  const names = Object.fromEntries(pal.groups);
  const item = (c, count) => {
    const b = el("button", "pk-item");
    // The same marker colour the words get in the text, so the two are seen to go together.
    const sw = el("span", "pk-sw");
    sw.style.background = groupDot(c.group);
    sw.dataset.g = c.group;
    b.append(sw, el("span", "pk-label", c.label));
    b.onclick = () => pick(c);
    return b;
  };

  // As in an emoji picker: a row of emoji above that jumps to a group and shows the one in view,
  // and a small heading over each group that stays at the top while its group scrolls under it.
  const tabs = el("div", "pk-tabs");
  top.after(tabs);
  const list = el("div", "pk-list");
  bodyEl.appendChild(list);
  const all = [];
  const blocks = [];
  // The group last pressed stays lit, though the end of the list cannot scroll it to the top.
  let pressed = null;
  const block = (key, title, emoji, n) => {
    const sec = el("section", "pk-sec");
    const h = el("div", "pk-head");
    h.textContent = title;
    const g = el("div", "pk-grid");
    sec.append(h, g);
    list.appendChild(sec);
    const r = el("button", "pk-tab", emoji);
    r.title = title;
    r.onmousedown = e => e.preventDefault();
    r.onclick = () => { pressed = r; bodyEl.scrollTop = sec.offsetTop - list.offsetTop; paintRail(); };
    tabs.appendChild(r);
    blocks.push([sec, r]);
    return g;
  };
  // alone: a line that is in no script.
  const used = extra.alone ? [] : usedInScript(want, pal);
  if (used.length) {
    const g = block("used", T`この台本で使った`, GROUP_EMOJI.used, used.length);
    for (const [c, n] of used) { const b = item(c, n); g.appendChild(b); all.push([c, b]); }
  }
  for (const [key, name] of pal.groups) {
    const cs = pal.items.filter(c => c.group === key);
    if (!cs.length) continue;
    const g = block(key, told(name), GROUP_EMOJI[key] || GROUP_EMOJI.none, cs.length);
    for (const c of cs) { const b = item(c); g.appendChild(b); all.push([c, b]); }
  }
  const paintRail = () => {
    const top = bodyEl.scrollTop + list.offsetTop + 4;
    let cur = blocks[0];
    for (const x of blocks) if (x[0].offsetTop <= top) cur = x;
    if (pressed) cur = blocks.find(x => x[1] === pressed) || cur;
    for (const x of blocks) x[1].classList.toggle("on", x === cur && !typed().q);
  };
  bodyEl.addEventListener("scroll", paintRail);
  bodyEl.addEventListener("wheel", () => { pressed = null; }, { passive: true });
  const whole = [...list.childNodes];
  const grid = list;
  let found = [], hot = -1, seq = 0, soon = false;
  const choices = () => (typed().q ? found : all);
  const paintHot = () => {
    box.querySelectorAll(".pk-item.hot").forEach(b => b.classList.remove("hot"));
    const x = choices()[hot];
    if (x) { x[1].classList.add("hot"); x[1].scrollIntoView({ block: "nearest" }); }
  };
  const showFound = () => {
    grid.textContent = "";
    paintRail();
    const q = typed().q, full = inp.value.trim();
    if (!q) { grid.append(...whole); return; }
    // A word not in the list can be put in as it is, with a press as well as with Enter.
    const free = () => {
      if (!extra.onFree) return null;
      const b = el("button", "pk-item pk-free");
      b.append(el("span", "pk-label", T`「${full}」のまま入れる`));
      b.onmousedown = e => e.preventDefault();
      b.onclick = () => freeIn(full);
      return b;
    };
    // Until the search by meaning is ready, only names with these letters are found.
    if (soon) grid.appendChild(el("div", "pk-empty", T`似た言葉の検索を準備中…`));
    if (!found.length) { const f = free(); if (f || !soon) grid.appendChild(f || el("div", "pk-empty", T`近いものが見つかりません`)); return; }
    const g = el("div", "pk-grid near");
    for (const x of found) g.appendChild(x[1]);
    grid.appendChild(g);
    const f = free();
    if (f) grid.appendChild(f);
  };
  let asked = "";
  const ask = async () => {
    const q = typed().q;
    const my = ++seq;
    if (!q || (extra.onFree && /^[=＝]/.test(q))) asked = q;
    if (!q) { found = []; hot = -1; showFound(); paintHot(); return; }
    // =よみ: the words' reading, not an acting.
    if (extra.onFree && /^[=＝]/.test(q)) {
      found = []; hot = -1; grid.textContent = ""; paintRail();
      if (q.length > 1) grid.appendChild(el("div", "pk-empty", T`読み：${q.slice(1).trim()}`));
      return;
    }
    const x = await actingLike(want, q);
    if (my !== seq || !x) return;
    soon = !!x.status && x.status.state === "loading";
    found = x.items.map(c => [c, item(c)]);
    // What is shown is now of these words, not before.
    asked = q;
    hot = 0;
    showFound();
    paintHot();
    // Asked for again once it is, if the same words still stand there.
    while (soon) {
      await new Promise(f => setTimeout(f, 700));
      if (my !== seq || !inp.isConnected) return;
      const s = await actingLike(want, "");
      if (my !== seq || !inp.isConnected) return;
      if (s && s.status.state !== "loading") { ask(); return; }
    }
  };
  let timer = 0;
  // What is written is taken: the nearest candidate, else (for a range being made) the words as typed.
  const take = async () => {
    clearTimeout(timer);
    const q = typed().q, full = inp.value.trim();
    if (!full) return;
    if (extra.onFree && /^[=＝]/.test(full)) { extra.onFree(full); return; }
    if (q !== asked) await ask();
    if (inp.value.trim() !== full || !inp.isConnected) return;
    const x = q === asked && choices()[Math.max(0, hot)];
    if (x) pick(x[0]); else if (extra.onFree) freeIn(full);
  };
  const closers = /[ 　\]」］]/g;
  const typedIn = () => {
    if (extra.onInput) extra.onInput(inp.value);
    if (extra.closers && closers.test(inp.value)) { inp.value = inp.value.replace(closers, ""); if (extra.onInput) extra.onInput(inp.value); take(); return; }
    clearTimeout(timer);
    timer = setTimeout(ask, 150);
  };
  // Moved to with the arrows: Enter takes that entry, whatever is typed.
  let arrowed = false;
  inp.addEventListener("input", e => { arrowed = false; if (e.isComposing) { if (extra.onInput) extra.onInput(inp.value); return; } typedIn(); });
  inp.addEventListener("compositionend", () => setTimeout(typedIn));
  inp.addEventListener("keydown", e => {
    if (e.isComposing) return;
    const n = choices().length;
    if (e.key === "Escape") { e.preventDefault(); if (extra.onCancel) extra.onCancel(); else backToLine(); return; }
    // Backspace with nothing typed: going back past where the window was asked for.
    if (e.key === "Backspace" && !inp.value && extra.onBack) { e.preventDefault(); extra.onBack(); return; }
    if (e.key === "Enter" && inp.value.trim() && !arrowed) { e.preventDefault(); take(); return; }
    if (!n) return;
    // Two columns: up and down go a row, left and right one entry.
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
    if (step) { e.preventDefault(); arrowed = true; hot = hot < 0 ? 0 : (hot + step + n) % n; paintHot(); }
    if (e.key === "Enter" && choices()[Math.max(0, hot)]) { e.preventDefault(); pick(choices()[Math.max(0, hot)][0]); }
  });
  // What is there now: chosen from the start, so arrows go on from it.
  // What is there now is marked; the lit one is chosen, so arrows go on from it, and the list
  // opens at it, in its group rather than among the ones this script used.
  function markCur() {
    box.querySelectorAll(".pk-item.cur").forEach(b => b.classList.remove("cur"));
    const now = current ? [current] : [];
    const first = hot < 0;
    now.forEach(part => {
      const conv = (state && state.acting && state.acting[want === "sound" ? "sound" : "acting"][part]) || null;
      const k = all.findLastIndex(([c]) => c.label === part || (conv && c.tag === conv.tag));
      if (k < 0) return;
      all.filter(([c]) => c === all[k][0]).forEach(([, b]) => b.classList.add("cur"));
      if (first) hot = k;
    });
    if (first) paintHot();
  }
  markCur();
  box.hidden = false;
  placeSelbar();
  // The list keeps this height while words are typed, so the window does not jump.
  bodyEl.style.height = `${bodyEl.offsetHeight}px`;
  if (box.keepScroll != null) { bodyEl.scrollTop = box.keepScroll; box.keepScroll = null; }
  // Its group from the top, whole; only when it lies further down than that shows, right under the group's name.
  else if (hot >= 0) {
    const b = all[hot][1], sec = b.closest(".pk-sec");
    bodyEl.scrollTop = sec.offsetTop - list.offsetTop;
    const r = b.getBoundingClientRect(), q = bodyEl.getBoundingClientRect();
    if (r.bottom > q.bottom) bodyEl.scrollTop += r.top - q.top - sec.firstChild.offsetHeight;
  }
  paintRail();
  inp.focus();
  return inp;
}
// A choice is put in and the window stays, open on what was just put in, so the next one can be tried.
function pickStay(row, start, edit, c) {
  const body = selbar.querySelector(".pk-body");
  const scroll = body ? body.scrollTop : null;
  editSel(edit, true);
  const text = row.el.querySelector(".text");
  const holder = [...text.querySelectorAll(".rg, .pt")].find(h => Number(h.dataset.o) === start);
  if (!holder) return;
  // Shown as what was chosen at once; the line is not painted again while the window is open.
  holder.classList.remove("err");
  if (holder.classList.contains("rg")) {
    holder.style.background = groupColor(c.group)[0];
    const lab = holder.querySelector(".lab");
    lab.classList.remove("err");
    fillRangeLabel(lab, c.label);
  }
  selbar.keepScroll = scroll;
  openMark(row, holder.classList.contains("pt") ? holder : holder.querySelector(".lab"));
}
// A label over a range or a point, pressed in a line as it is shown: the same window as when it was
// put in, to choose another one or take it out.
function openMark(row, mark) {
  const holder = mark.classList.contains("pt") ? mark : mark.parentElement;
  const o = Number(holder.dataset.o);
  const p = pieces(srcBody(row)).find(q => q.o === o && (q.t === "range" || q.t === "point"));
  if (!p) return;
  if ($("selbar").contains(document.activeElement)) document.activeElement.blur();
  closeSelbar(true);
  selTarget = { row, start: p.o, end: p.o + p.len };
  selbar.textContent = "";
  selbar.className = "asking picker";
  // Around the label and its words together, so the window covers neither.
  const a = mark.getBoundingClientRect(), w = holder.getBoundingClientRect();
  selbar.anchor = { left: w.left, right: w.right, top: Math.min(a.top, w.top), bottom: Math.max(a.bottom, w.bottom) };
  // Opened from the line as it is shown: closed, it goes back to being shown.
  const back = { onCancel: () => closeSelbar() };
  if (p.t === "point") {
    const put = w => { closeSelbar(true); selTarget = { row, start: p.o, end: p.o + p.len }; editSel((a, x, b) => [`${a}(${escWords(w)})${b}`, 0], true); };
    candidatePicker(selbar, "sound", T`音「${p.w}」を変更`, c => pickStay(row, p.o, (a, x, b) => [`${a}(${escWords(c.label)})${b}`, 0], c),
      () => editSel((a, x, b) => [a + b, 0], true), p.w, { ...back, onFree: put });
  } else {
    const put = w => { closeSelbar(true); selTarget = { row, start: p.o, end: p.o + p.len }; editSel((a, x, b) => [`${a}[${p.text}](${escWords(w)})${b}`, 0], true); };
    candidatePicker(selbar, "acting", T`「${plainWords(p.text)}」の演技を変更`, c => pickStay(row, p.o, (a, x, b) => [`${a}[${p.text}](${escWords(c.label)})${b}`, 0], c),
      () => editSel((a, x, b) => [a + p.text + b, 0], true), p.acting, { ...back, onFree: put });
  }
}
// The acting off, the words kept where they were.
function dropActing(row, g) {
  const p = pieces(srcBody(row)).find(q => q.t === "range" && q.o === Number(g.dataset.o));
  if (!p) return;
  closeSelbar(true);
  selTarget = { row, start: p.o, end: p.o + p.len };
  editSel((a, x, b) => [a + p.text + b, a.length], !row.el.contains(document.activeElement));
  hideEdges();
}
function askActing() {
  const t = selTarget;
  const whole = srcBody(t.row);
  if (t.start === 0 && t.end >= whole.trimEnd().length) {
    if (t.row.dirty) commitRow(t.row);
    lineActingPicker(t.row, t.rect || t.row.el.querySelector(".text").getBoundingClientRect());
    return;
  }
  selbar.textContent = "";
  selbar.className = "asking picker";
  markSelection(t);
  candidatePicker(selbar, "acting", T`「${plainWords(srcBody(t.row).slice(t.start, t.end))}」の演技`, c =>
    pickStay(t.row, t.start, (a, x, b) => [`${a}[${x}](${escWords(c.label)})${b}`, 0], c));
}
// A reading pressed over its characters: the same window, to write another one or take it off.
function openReading(row, rb) {
  const text = row.el.querySelector(".text");
  if ($("selbar").contains(document.activeElement)) document.activeElement.blur();
  closeSelbar(true);
  const o = Number(rb.dataset.o);
  selTarget = { row, start: o, end: o + Number(rb.dataset.len), rect: rb.getBoundingClientRect() };
  const base = rb.querySelector(".rbb").textContent;
  selbar.textContent = "";
  selbar.className = "asking";
  const head = el("div", "cap");
  head.innerHTML = `<span>${T`「${esc(base)}」の読み`}</span>`;
  const inp = el("input");
  inp.value = rb.dataset.y;
  inp.placeholder = T`空にすると読みを外します`;
  const put = y => {
    editSel((a, x, b) => [`${a}${y ? `[${escWords(base)} =${escWords(y)}]` : escWords(base)}${b}`, 0], true);
  };
  const line = el("div", "pk-top");
  const x = el("button", "pk-remove");
  x.innerHTML = svg("trash");
  x.title = T`この読みを外す`;
  x.onmousedown = e => e.preventDefault();
  x.onclick = () => put("");
  line.append(inp, x);
  selbar.append(head, line);
  withOk(inp, () => put(inp.value.trim()), T`この読みにする`);
  const r = rb.getBoundingClientRect();
  selbar.anchor = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  selbar.hidden = false;
  placeSelbar();
  inp.focus();
  inp.select();
  inp.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); closeSelbar(); }
  });
  void text;
}
function askReading() {
  const t = selTarget;
  const word = plainWords(srcBody(t.row).slice(t.start, t.end));
  selbar.textContent = "";
  selbar.className = "asking";
  markSelection(t);
  const head = el("div", "cap");
  head.innerHTML = `<span>${T`「${esc(word)}」の読み`}</span>`;
  const inp = el("input");
  inp.placeholder = T`ひらがなで`;
  selbar.append(head, inp);
  // The Enter is the window's: it must not reach the line (it would split it after the reading).
  withOk(inp, () => {
    const y = inp.value.trim();
    if (!y) return;
    editSel((a, x, b) => [`${a}[${x} =${escWords(y)}]${b}`, (`${a}[${x} =${escWords(y)}]`).length]);
  }, T`この読みを入れる`);
  placeSelbar();
  inp.focus();
  inp.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); backToLine(); }
  });
}

// ---------- the ends of an acting, dragged ----------
// The range the caret is in is shown a little deeper, with a thin grip at each end. Only then: not
// on hover. Dragged, the range takes in or gives up words; it does not cross another acting or a
// point, and a reading goes with its characters. What is typed while a range is deep goes into it;
// → at its end steps out of it, and the depth goes.
const edges = [el("div", "edge"), el("div", "edge")];
edges.forEach((g, k) => { g.dataset.side = k ? "end" : "start"; g.hidden = true; document.body.appendChild(g); });
let edgeOf = null, edgeDrag = false;
function showEdges(g) {
  edgeOf = g;
  const rs = [...g.getClientRects()].filter(r => r.width > 0);
  if (!rs.length) return;
  const a = rs[0], b = rs[rs.length - 1];
  const c = state && state.acting && state.acting.acting[g.dataset.acting];
  const tone = c ? groupColor(c.group)[1] : "#666";
  for (const [x, r, k] of [[edges[0], a, 0], [edges[1], b, 1]]) {
    x.hidden = false;
    // Hung just under the line, so the words stay free to click and the grip is not on them.
    x.style.left = `${(k ? r.right : r.left) - 12}px`;
    x.style.top = `${r.bottom - 6}px`;
    x.style.setProperty("--tone", tone);
  }
}
function hideEdges() { if (!edgeDrag) { edges.forEach(x => (x.hidden = true)); edgeOf = null; } }
let edgeHover = null;
function paintActive() {
  if (edgeDrag) return;
  const g = edgeHover;
  document.querySelectorAll(".rg.on").forEach(x => { if (x !== g) x.classList.remove("on"); });
  if (g) { g.classList.add("on"); showEdges(g); } else hideEdges();
}
// The selection changes many times in a frame while a hand drags or types; what it starts (the
// window for chosen words, the deep range and its grips) is done once, at the frame.
let selFrame = 0;
document.addEventListener("selectionchange", () => {
  if (selFrame) return;
  selFrame = requestAnimationFrame(() => {
    selFrame = 0;
    onSelection();
    paintActive();
  });
});
editor.addEventListener("scroll", () => { if (edgeOf) showEdges(edgeOf); }, true);
// The hand over a range: its grips come at once. They go at once too, as soon as the hand is out of
// the range with a margin around it (wide enough to reach the grips hung under its ends): no waiting.
const EDGE_PAD = 20;
editor.addEventListener("mouseover", e => {
  const g = !edgeDrag && e.target.closest && e.target.closest(".text[data-rendered] .rg:not(.pend)");
  if (!g || edgeHover === g) return;
  edgeHover = g;
  showEdges(g);
});
document.addEventListener("mousemove", e => {
  if (!edgeHover || edgeDrag) return;
  if (edges.some(x => !x.hidden && x.contains(e.target))) return;
  const near = edgeHover.isConnected && [...edgeHover.getClientRects()].some(r =>
    e.clientX >= r.left - EDGE_PAD && e.clientX <= r.right + EDGE_PAD && e.clientY >= r.top - EDGE_PAD - 18 && e.clientY <= r.bottom + EDGE_PAD + 12);
  if (near) return;
  edgeHover = null;
  paintActive();
}, { passive: true });
// A place in the line as the script has it, counted as if the range p had no marks: the same count
// whatever the range spans, so it can be compared while the range is being moved.
function flatPlace(p, x) {
  const wEnd = p.to + p.wl, end = p.o + p.len;
  return x <= p.o ? x : x < p.to ? p.o : x <= wEnd ? x - 1 : x < end ? wEnd - 1 : x - (end - wEnd) - 1;
}
// Where the range would be with one end at the place f (counted as flatPlace counts).
function moveEdge(body, p, side, f) {
  const wEnd = p.to + p.wl, end = p.o + p.len, marks = end - wEnd + 1;
  const flat = body.slice(0, p.o) + body.slice(p.to, wEnd) + body.slice(end);
  let a = p.o, b = wEnd - 1;
  let lo = headLen(body), hi = flat.length;
  for (const q of pieces(body)) {
    if (q.t === "text" || q.t === "reading" || q.o === p.o) continue;
    if (q.o < p.o) lo = Math.max(lo, q.o + q.len);
    else hi = Math.min(hi, q.o - marks);
  }
  if (side === "start") a = Math.max(lo, Math.min(f, b - 1)); else b = Math.min(hi, Math.max(f, a + 1));
  // A reading goes with its characters; an escape is not cut.
  for (const r of pieces(flat)) {
    if (r.t !== "reading") continue;
    const ma = r.o, mb = ma + r.len;
    if (a > ma && a < mb) a = ma;
    if (b > ma && b < mb) b = mb;
  }
  if (flat[a - 1] === "\\" && isEsc(flat[a])) a--;
  if (flat[b - 1] === "\\" && isEsc(flat[b])) b++;
  if (blank(flat, a, b)) return body;
  return flat.slice(0, a) + "[" + flat.slice(a, b) + body.slice(wEnd, end) + flat.slice(b);
}
// The grip holds the pointer while it is dragged: the cursor stays ew-resize over everything and
// nothing under the pointer is hovered, so the page is not styled again at each move or at the press
// and the release (a class on the body did that, for every element on the page).
edges.forEach(x => x.addEventListener("mousedown", e => { e.preventDefault(); e.stopPropagation(); }));
edges.forEach(x => x.addEventListener("pointerdown", e => {
  if (e.button !== 0 || !edgeOf) return;
  e.stopPropagation();
  const side = x.dataset.side;
  let g = edgeOf;
  // The line may have been drawn again since the grips were put out (a save comes back and paints
  // it): the range is then the one now just over the grip.
  if (!g.isConnected) {
    const r = x.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + 8 + (side === "end" ? -3 : 3), r.top - 6);
    g = hit && hit.closest(".text[data-rendered] .rg");
    if (!g) return;
    edgeOf = g;
  }
  const row = rows.find(r => r.el.contains(g));
  if (!row) return;
  const text = row.el.querySelector(".text");
  const body = srcBody(row);
  const p = pieces(body).find(q => q.t === "range" && q.o === Number(g.dataset.o));
  if (!p) return;
  edgeDrag = true;
  x.classList.add("held");
  let next = body;
  let now = p;
  const marksOf = b => pieces(b).filter(q => q.t === "range" || q.t === "point");
  const nth = marksOf(body).findIndex(q => q.o === p.o);
  // The grip hangs under the line: the place is read on the line itself, not in the gap below it.
  const tr = text.getBoundingClientRect();
  const dy = e.clientY - (g.getClientRects()[side === "end" ? g.getClientRects().length - 1 : 0].top + 13);
  const move = ev => {
    const y = Math.min(tr.bottom - 6, Math.max(tr.top + 6, ev.clientY - dy));
    // Off the words to the left or right of their line: the line's first or last letter.
    const all = document.createRange();
    all.selectNodeContents(text);
    const rs = [...all.getClientRects()].filter(r => r.width > 0);
    if (!rs.length) return;
    const on = rs.filter(r => y >= r.top && y <= r.bottom);
    const line = on.length ? on : rs.filter(r => r.bottom >= rs[rs.length - 1].top);
    const ln = { left: Math.min(...line.map(r => r.left)), right: Math.max(...line.map(r => r.right)) };
    const first = line.includes(rs[0]), last = line.includes(rs[rs.length - 1]);
    let s;
    if (ev.clientX <= ln.left && first) s = headLen(next);
    else if (ev.clientX >= ln.right && last) s = next.length;
    else {
      s = hitAt(text, Math.min(ln.right - 1, Math.max(ln.left + 1, ev.clientX)), y, null);
    }
    // s is a place in the line as it is drawn now, with the range where the drag has put it so far.
    const n = moveEdge(body, p, side, flatPlace(now, s));
    if (n === next) return;
    next = n;
    // The range keeps its place among the marks of the line: the drag stops at its neighbours.
    now = marksOf(next)[nth] || now;
    drawLine(text, next, row);
    fitLabels(text);
    const ng = [...text.querySelectorAll(".rg")].find(y => Number(y.dataset.o) === now.o);
    if (ng) { ng.classList.add("on"); showEdges(ng); }
  };
  hold(e, { still: true, slack: 1, move,
    done: () => {
      edgeDrag = false;
      x.classList.remove("held");
      edgeHover = null;
      hideEdges();
    },
    drop: () => {
      if (next === body) return;
      setBody(row, next);
      commitRow(row);
      paintActive();
      return saving;
    },
    lost: () => { if (next !== body) drawLine(text, body, row); } });
}));

