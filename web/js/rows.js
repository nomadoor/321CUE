// ---------- rows ----------
const sameLine = i => !!(state && rows[i] && state.lines[i] && state.lines[i].raw === rows[i].raw);
// While a line put in or taken away above it is on its way to be saved, a line keeps what was known of it.
function lineState(i) {
  const row = rows[i];
  if (sameLine(i)) row.known = state.lines[i];
  return row && row.known && row.known.raw === row.raw ? row.known : null;
}

// The rows of a script. A line that was there before keeps its id, so its clip and its being chosen
// on the timeline stay with it.
function makeRows(text) {
  dropPick();
  const ids = new Map();
  for (const r of rows) ids.set(r.raw, [...(ids.get(r.raw) || []), r.id]);
  const lines = text.split("\n");
  trailingNewline = text.endsWith("\n") || text === "";
  if (text.endsWith("\n")) lines.pop();
  rows = (lines.length ? lines : [""]).map(raw => {
    const row = makeRow(raw), id = (ids.get(raw) || []).shift();
    if (id) row.id = id;
    return row;
  });
  editor.replaceChildren(...rows.map(r => r.el));
}
function buildRows() {
  makeRows(state.text);
  version = state.version;
  baseText = currentText();   // as the rows say it: an empty script is one empty row
  paintRows(true);
  paintMarks();
}

// Automatic mode: a line is made when the hand stops, not only when the caret leaves, so what was
// just written can be heard at once.
let idleTimer = 0;
function idleCommit(row) {
  clearTimeout(idleTimer);
  if (!state || !state.auto) return;
  idleTimer = setTimeout(() => { if (composing) { idleCommit(row); return; } if (row.dirty && parseRaw(readRow(row)).kind === "dialogue") commitRow(row); }, 1500);
}

// The character offset in the line's text at a point, or null when the point is not in it.
function offsetAtPoint(text, x, y) {
  const c = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
  return c ? offsetOf(text, c.startContainer, c.startOffset) : null;
}
function offsetOf(text, node, at) {
  if (!node || !text.contains(node)) return null;
  const r = document.createRange();
  r.selectNodeContents(text);
  r.setEnd(node, at);
  return r.toString().length;
}
// The letters of a line chosen from one place in it to the one the hand is at.
function chooseTo(text, from, e) {
  const b = text.getBoundingClientRect();
  // Beside the line it is at that end of it.
  const f = offsetAtPoint(text, Math.max(b.left + 1, Math.min(b.right - 1, e.clientX)), Math.max(b.top + 1, Math.min(b.bottom - 1, e.clientY)));
  const s = f === null ? null : rangeAt(text, from, from), t = s && rangeAt(text, f, f);
  if (t) getSelection().setBaseAndExtent(s.startContainer, s.startOffset, t.startContainer, t.startOffset);
}
// Every row starts as a copy of one made once.
const rowTemplate = document.createElement("template");
rowTemplate.innerHTML = `<div class="row"><div class="handle"><button tabindex="-1" title="${T`ドラッグで並べ替え、右クリックでメニュー`}" aria-label="${T`行のメニュー`}">${svg("grip")}</button></div><div class="who" tabindex="0"></div><div class="text" lang="ja" contenteditable="plaintext-only" spellcheck="false"></div><div class="side"></div></div>`;
let rowIds = 0;   // a row keeps its own wherever it goes
function makeRow(raw) {
  const r = rowTemplate.content.firstChild.cloneNode(true);
  const row = { raw, el: r, dirty: false, id: ++rowIds };
  const text = r.querySelector(".text");
  // Only what is typed in opens a mark: a letter taken away (Backspace) that leaves a ( or [ before
  // the caret is not the start of a new one.
  text.addEventListener("input", e => { row.dirty = true; row.undone = e.inputType === "historyUndo"; if ($("gen-go").disabled) paintGen(); fitHead(row, e.isComposing); if (!e.isComposing && liveKind(row)) { fitHead(row); return; } if (!e.isComposing && (!e.inputType || e.inputType === "insertText" || e.inputType === "insertCompositionText")) typedMark(row); idleCommit(row); paintThreads(); });
  text.addEventListener("compositionend", () => setTimeout(() => { fitHead(row); if (!liveKind(row)) typedMark(row); fitHead(row); }));
  // Several lines pasted are several lines of the script, each as its mark says; a line with no mark
  // is said by the one speaking, as a line begun with Enter is. One line goes in as typed letters do,
  // but for one written 名前「セリフ」 where nothing is written yet.
  text.addEventListener("paste", e => {
    const s = (e.clipboardData && e.clipboardData.getData("text/plain")) || "";
    const now = text.textContent;
    if (!/[\r\n]/.test(s) && (now.slice(headLen(now)).trim() || castByPersona([s])[0] === s)) return;
    e.preventDefault();
    pasteLines(row, s);
  });
  // With a Japanese input method a bracket waits, underlined, for the next key before it is put in,
  // so its mark would open late. A bracket typed alone is put in at once: the line lets go of the
  // keyboard and takes it back (quietly: nothing is redrawn), which makes the input method settle.
  text.addEventListener("compositionupdate", e => {
    const d = e.data;
    if (!d || [...d].length !== 1 || !(isOpenKey(d) || isCloseKey(d) || OPEN(d))) return;
    setTimeout(() => {
      if (document.activeElement !== text) return;
      const at = caretOffset(text);
      row.quiet = true;
      text.blur();
      text.focus();
      row.quiet = false;
      placeCaret(text, at);
    });
  });
  text.addEventListener("keydown", e => { if (e.key === "Backspace" && !e.isComposing && pairBack(row)) { e.preventDefault(); e.stopImmediatePropagation(); } });
  text.addEventListener("keydown", e => onKey(e, row));
  // Like Cosense: the line being edited shows its source, the others show acting and readings.
  // The press and a drag happen on the line as it is shown; when the hand lets go, the line turns
  // to its source with the same characters chosen.
  // Being typed in, the browser chooses letters, until the hand leaves the line: that chooses
  // lines, as from a line not being typed in.
  text.addEventListener("mousedown", e => {
    if (text.dataset.rendered || e.button !== 0 || (MAC && e.ctrlKey)) return;
    // Pressed on letters already chosen, the browser would pick them up and drop them in another line.
    const was = getSelection();
    if (!e.shiftKey && !was.isCollapsed) was.collapseToEnd();
    const away = ev => {
      if (!ev.buttons) { stop(); return; }
      const j = rowAtY(ev.clientY), i = rows.indexOf(row);
      if (j === i || i < 0) return;
      stop();
      const s = getSelection();
      pickRows(i, ev, offsetOf(text, s.anchorNode, s.anchorOffset) ?? typedLength(text));
    };
    const stop = () => { removeEventListener("mousemove", away, true); removeEventListener("mouseup", stop, true); };
    addEventListener("mousemove", away, true);
    addEventListener("mouseup", stop, true);
  });
  text.addEventListener("mousedown", e => {
    if (!text.dataset.rendered || e.button !== 0) return;
    const del = e.target.closest(".rg:not(.pend) > .del");
    if (del) { e.preventDefault(); e.stopPropagation(); dropActing(row, del.parentElement); return; }
    const nmEl = e.target.closest(".hd .nm");
    if (nmEl) { e.preventDefault(); e.stopPropagation(); pickKind(rows.indexOf(row)); return; }
    const laEl = e.target.closest(".hd .la");
    if (laEl) { e.preventDefault(); e.stopPropagation(); openLineActing(row, laEl); return; }
    const mark = e.target.closest(".rg:not(.pend) > .lab, .pt");
    if (mark) { e.preventDefault(); e.stopPropagation(); openMark(row, mark); return; }
    const yomi = e.target.closest(".yomi");
    if (yomi) { e.preventDefault(); e.stopPropagation(); openReading(row, yomi.parentElement); return; }
    if (document.activeElement === text) return;
    // As in Cosense, the line turns to its source the moment the hand goes down, with the caret at
    // the place pressed (the nearest place between two letters of the line as drawn). A drag from
    // there chooses letters in the source.
    e.preventDefault();
    const a = hitAt(text, e.clientX, e.clientY, e.target);
    openText(row);
    const from = Math.min(a, typedLength(text));
    placeCaret(text, from);
    // While the hand is down, the window for chosen letters waits (onSelection) until it lets go.
    text.pressing = true;
    const move = ev => {
      if (!ev.buttons) { up(); return; }   // let go where it was not told here
      const j = rowAtY(ev.clientY), i = rows.indexOf(row);
      if (j !== i && i >= 0) {
        removeEventListener("mousemove", move, true);
        removeEventListener("mouseup", up, true);
        pickRows(i, ev, from);
        return;
      }
      chooseTo(text, from, ev);
    };
    const up = () => {
      removeEventListener("mousemove", move, true);
      removeEventListener("mouseup", up, true);
      text.pressing = false;
      requestAnimationFrame(onSelection);
    };
    addEventListener("mousemove", move, true);
    addEventListener("mouseup", up, true);
  });
  text.addEventListener("focus", () => {
    dropPick();
    r.classList.add("focus");
    tellFocus(rows.indexOf(row));
    if (text.dataset.rendered && !text.pressing) openText(row);
    fitHead(row);
    paintRowNotes(rows.indexOf(row));
  });
  text.addEventListener("blur", () => {
    if (row.quiet) return;
    row.before = null;
    // The acting/reading/sound window took the keyboard: the line stays as it is (no redraw, no
    // jump between source and rich) until the window closes.
    if (selbar.classList.contains("asking") && selTarget && selTarget.row === row) return;
    text.style.textIndent = "";
    text.classList.remove("nowords");
    if (window.CSS && CSS.highlights) CSS.highlights.delete("cue-head");
    r.classList.remove("focus");
    paintNote();
    commitRow(row);
    const i = rows.indexOf(row);
    if (i >= 0) paintRow(i);
  });
  // Tab goes round the line itself: name, acting, words, and back to the name (Shift+Tab the other
  // way); the words are entered at their end. Another line is reached with the arrows in the words.
  r.addEventListener("keydown", e => {
    if (e.key !== "Tab" || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
    const stops = [r.querySelector(":scope > .who"), r.querySelector(":scope > .lineact"), text].filter(Boolean);
    const at = stops.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    const next = stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length];
    if (next === text) { const t = openText(row); placeCaret(t, t.textContent.length); }
    else next.focus();
  });
  const whoEl = r.querySelector(".who");
  whoEl.addEventListener("click", () => pickKind(rows.indexOf(row)));
  // Reached with Tab: Enter or Space opens the same window, and the keyboard comes back here.
  whoEl.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && !e.isComposing) { e.preventDefault(); pickKind(rows.indexOf(row), whoEl); } });
  r.querySelector(".handle button").addEventListener("mousedown", e => grabRow(e, row));
  r.querySelector(".handle button").addEventListener("contextmenu", e => { e.preventDefault(); rowMenu(row); });
  return row;
}

// ---------- handle: drag to reorder, right-click for the menu ----------
// The row held follows the hand; the rows it passes slide out of its way, so the new order is seen
// as it is made. Let go, it settles into its place and the order is kept.
function grabRow(e, row) {
  if (e.button !== 0) return;
  const s0 = editor.scrollTop;
  let i = rows.indexOf(row);
  let dragging = false, j = i;
  let tops = null, h = 0;
  const move = (ev, dx, y) => {
    if (!dragging) {
      dragging = true;
      dropPick();
      hidePop();
      hidePlus();
      for (const r of rows) commitRow(r);
      tops = rows.map(r => [r.el.offsetTop, r.el.offsetHeight]);
      h = row.el.offsetHeight + parseFloat(getComputedStyle(row.el).marginBottom);
      cardAround(row.el);
      row.el.classList.add("dragging");
      for (const r of rows) if (r !== row) r.el.classList.add("shifting");
    }
    const dy = y + editor.scrollTop - s0;
    row.el.style.transform = `translateY(${dy}px)`;
    const mid = tops[i][0] + dy + h / 2;
    j = i;
    for (let k = 0; k < rows.length; k++) {
      if (k === i) continue;
      const m = tops[k][0] + tops[k][1] / 2;
      const by = k > i && mid > m ? -h : k < i && mid < m ? h : 0;
      if (by < 0) j = Math.max(j, k);
      if (by > 0) j = Math.min(j, k);
      rows[k].el.style.transform = by ? `translateY(${by}px)` : "";
    }
  };
  const settle = to => {
    // The order is changed at once; every row then glides from where it is seen to its new place,
    // so nothing jumps whatever the rows' heights and spaces are.
    const seen = new Map(rows.map(r => [r, r.el.getBoundingClientRect().top]));
    for (const r of rows) { r.el.classList.remove("shifting", "settling"); r.el.style.transform = ""; }
    const kept = to !== i ? moveRow(i, to) : null;
    const moved = [];
    for (const r of rows) {
      const d = seen.get(r) - r.el.getBoundingClientRect().top;
      if (Math.abs(d) > 0.5) { r.el.style.transform = `translateY(${d}px)`; moved.push(r); }
    }
    void editor.offsetHeight;
    for (const r of moved) { r.el.classList.add("settling"); r.el.style.transform = ""; }
    setTimeout(() => { for (const r of rows) r.el.classList.remove("settling", "dragging"); }, 200);
    return kept;
  };
  hold(e, { still: true, slack: 4, move, drop: () => settle(j), lost: () => { if (dragging) settle(i); } });
}
// The card under the held row is laid round what is written in it: as far above the first line's
// middle as below the last line's, whatever empty room the row keeps above it (a scene's space).
function cardAround(el) {
  const t = el.querySelector(":scope > .text"), hd = el.querySelector(":scope > .handle");
  const cs = getComputedStyle(t), lh = parseFloat(cs.lineHeight) || 26;
  const first = hd.offsetTop + hd.offsetHeight / 2;
  const last = Math.max(first, t.offsetTop + t.offsetHeight - parseFloat(cs.paddingBottom) - lh / 2);
  // An acting label over the words is taken in too, and there is as much room under the words.
  const o = el.getBoundingClientRect().top;
  const labs = [...el.querySelectorAll(".rg .lab")].map(n => n.getBoundingClientRect().top - o);
  const room = Math.max(22, ...labs.map(y => first - y + 5));
  const top = first - room, bottom = last + room;
  el.style.setProperty("--card-top", top + "px");
  el.style.setProperty("--card-h", bottom - top + "px");
}
function moveRow(i, j, fromHistory) {
  for (const r of rows) commitRow(r);
  const row = rows[i];
  rows.splice(i, 1);
  rows.splice(j, 0, row);
  if (j + 1 < rows.length) rows[j + 1].el.before(row.el); else rows[j - 1].el.after(row.el);
  return save(fromHistory);
}

function insertRowAfter(i, raw, caret) {
  const nr = makeRow(raw);
  rows.splice(i + 1, 0, nr);
  rows[i].el.after(nr.el);
  paintRow(i + 1);
  const t = openText(nr);
  placeCaret(t, caret === undefined ? t.textContent.length : caret);
  save();
}

// Top: things to add below. Bottom: duplicate and delete. Each is one click.
function rowMenu(row) {
  hidePop();
  const i = rows.indexOf(row);
  commitRow(row);
  const handle = row.el.querySelector(".handle button");
  const menu = el("div", "menu");
  const sub = () => {
    document.querySelectorAll(".submenu").forEach(m => m.remove());
    const s = el("div", "submenu");
    document.body.appendChild(s);
    const list = el("div");
    const fill = q => {
      list.textContent = "";
      // The personas, then the names the script uses that have none yet.
      const names = [...state.personas.map(p => p.name)];
      for (const r of rows) { const l = parseRaw(r.raw); if (l.kind === "dialogue" && l.speaker && !names.includes(l.speaker)) names.push(l.speaker); }
      for (const n of names.filter(n => !q || n.includes(q))) {
        const p = persona(n);
        opt(list, n, () => { hidePop(); insertRowAfter(i, `@${n} `); }, { avatar: n, play: (p && p.voice_url) || null });
      }
      if (q && !names.includes(q)) opt(list, T`「${q}」の行を追加`, () => { hidePop(); insertRowAfter(i, `@${q} `); });
    };
    s.appendChild(list);
    const inp = el("input");
    inp.placeholder = T`検索…`;
    inp.addEventListener("input", () => fill(inp.value.trim()));
    inp.addEventListener("keydown", e => { if (!e.isComposing && e.key === "Enter") { e.preventDefault(); list.querySelector(".opt")?.click(); } });
    s.appendChild(inp);
    fill("");
    place(s, addLine.getBoundingClientRect(), { side: "right", gap: 10 });
  };
  const addLine = opt(menu, T`行を追加`, sub, { chev: true });
  addLine.addEventListener("mouseenter", sub);
  const leave = () => document.querySelectorAll(".submenu").forEach(m => m.remove());
  if (parseRaw(row.raw).kind === "dialogue") {
    opt(menu, T`この行全体の演技`, () => { hidePop(); const l = row.el.querySelector(":scope > .lineact > .in"); lineActingPicker(row, (l || handle).getBoundingClientRect()); }).addEventListener("mouseenter", leave);
    sep(menu);
  }
  opt(menu, T`場面を追加`, () => { hidePop(); insertRowAfter(i, "# "); }).addEventListener("mouseenter", leave);
  opt(menu, T`メモを追加`, () => { hidePop(); insertRowAfter(i, "// "); }).addEventListener("mouseenter", leave);
  sep(menu);
  const pr = pickedRange();
  if (pr && pr[1] > pr[0] && i >= pr[0] && i <= pr[1]) {
    const n = pr[1] - pr[0] + 1;
    opt(menu, T`${n} 行を複製`, () => { hidePop(); dupPicked(); }).addEventListener("mouseenter", leave);
    opt(menu, T`${n} 行を削除`, () => { hidePop(); removePicked(); }, { cls: "red" }).addEventListener("mouseenter", leave);
  } else {
  opt(menu, T`複製`, () => { hidePop(); insertRowAfter(i, row.raw); }).addEventListener("mouseenter", leave);
  opt(menu, T`削除`, () => {
    hidePop();
    if (rows.length === 1) { row.raw = ""; paintRow(0); save(); return; }
    rows.splice(i, 1);
    row.el.remove();
    save();
  }, { cls: "red" }).addEventListener("mouseenter", leave);
  }
  document.body.appendChild(menu);
  place(menu, handle.getBoundingClientRect());
  handle.classList.add("held");
}

function personaMissing(name) {
  if (!state || !state.health || state.health.model === "mock") return false;
  const p = persona(name);
  return !p || !p.has_voice;
}

// What every row's look depends on besides its own line: the view, the personas, the voice software,
// the acting it knows, the number of takes. Made again only when the state or the view changes.
let paintContext = "";
function setPaintContext() {
  if (state) document.body.style.setProperty("--takes", state.takes_per_line);
  paintContext = JSON.stringify([state && [state.personas, state.health && [state.health.model, state.health.ok], state.acting, state.takes_per_line, state.auto]]);
}
// A row is painted from its place, its line, what the server knows of it and the context above. When
// none of these changed since it was last painted, painting it again would draw the same thing.
function rowKey(i) {
  return `${i}\u0000${rows[i].raw}\u0000${JSON.stringify(lineState(i))}\u0000${speedOf(rows[i], i)}\u0000${paintContext}`;
}
// Paint the rows that changed, and fit all their acting labels in one pass of measuring.
function paintRows(all) {
  const fits = [];
  rows.forEach((row, i) => { if (all || row.painted !== rowKey(i)) paintRow(i, fits); });
  fitLabelsAll(fits);
  paintThreads();
}

// ---------- runs of one person ----------
// Marked after every change of lines, once a frame at most.
let threadFrame = 0;
function paintThreads() {
  if (threadFrame) return;
  threadFrame = requestAnimationFrame(() => { threadFrame = 0; drawThreads(); });
}
function drawThreads() {
  const ps = rows.map(r => parseRaw(r.dirty ? readRow(r) : r.raw));
  // A line said by the same person as the line just above shows no name: only a faint mark stays,
  // and the lines of one person sit closer. The file still names the speaker on every line.
  ps.forEach((p, i) => {
    const prev = ps[i - 1];
    const cont = p.kind === "dialogue" && !!prev && prev.kind === "dialogue" && prev.speaker === p.speaker;
    rows[i].el.classList.toggle("cont", cont);
    const next = ps[i + 1];
    rows[i].el.classList.toggle("run", p.kind === "dialogue" && !!next && next.kind === "dialogue" && next.speaker === p.speaker);
  });
}
window.addEventListener("resize", paintThreads);
function paintRow(i, fits) {
  const row = rows[i];
  row.painted = rowKey(i);
  paintThreads();
  const p = parseRaw(row.raw);
  const r = row.el;
  // The classes a paint does not decide are kept, and whether the line goes on the one above is
  // decided now, not a frame later: a name drawn for one frame and then hidden is a flicker.
  r.className = `row ${p.kind}` + ["focus", "playing", "picking", "to-change", "run", "aim", "changed", "picked", "dragging", "shifting", "settling"].filter(c => r.classList.contains(c)).map(c => " " + c).join("");
  const up = i > 0 && rows[i - 1] ? parseRaw(rows[i - 1].dirty ? readRow(rows[i - 1]) : rows[i - 1].raw) : null;
  r.classList.toggle("cont", p.kind === "dialogue" && !!up && up.kind === "dialogue" && up.speaker === p.speaker);
  const who = r.querySelector(".who");
  // Drawn again only when who it is (or their picture) changed: a portrait made anew blinks.
  const pr = p.kind === "dialogue" && state ? persona(p.speaker) : null;
  const whoKey = p.kind === "dialogue" ? `d\u0000${p.speaker}\u0000${pr ? pr.image_url || "" : "?"}\u0000${colorOf(p.speaker)[0]}` : `k\u0000${p.kind}`;
  const sameWho = who.dataset.k === whoKey;
  who.dataset.k = whoKey;
  if (!sameWho) who.textContent = "";
  if (p.kind === "dialogue") {
    if (!sameWho) {
      const nm = el("span", "nm");
      nm.append(avatar(p.speaker), el("span", "n", p.speaker));
      who.appendChild(nm);
    }
    // The bar that runs down from the portrait through the lines the same person goes on with.
    const [pc0, pc1] = colorOf(p.speaker);
    r.style.setProperty("--pc0", pc0);
    r.style.setProperty("--pc1", pc1);
    const unknown = !!state && !persona(p.speaker);
    who.classList.toggle("unknown", unknown);
    who.classList.toggle("missing", !unknown && personaMissing(p.speaker));
    who.title = unknown ? T`ペルソナがまだありません` : personaMissing(p.speaker) ? T`声が設定されていません` : "";
  } else {
    if (!sameWho) who.appendChild(el("span", "kind", KIND_LABEL[p.kind] || ""));
    who.classList.remove("missing", "unknown");
    who.title = "";
  }
  const text = r.querySelector(".text");
  text.dataset.ph = PLACEHOLDER[p.kind];
  // Left as it is while its window is open, or while a grip of one of its ranges is in the hand:
  // what is shown there is newer than the script (a take coming in would draw it back).
  const held = (selbar.classList.contains("asking") && selTarget && selTarget.row === row) || (edgeDrag && edgeOf && r.contains(edgeOf));
  if (text.contentEditable !== "plaintext-only") text.contentEditable = "plaintext-only";
  if (document.activeElement !== text && !held) {
    // Dialogue is drawn: acting over its words, sounds as small tags. Other lines have no marks.
    if (p.kind === "dialogue") drawRich(row, fits);
    else { delete text.dataset.rendered; text.classList.remove("ph"); text.textContent = editBody(row); }
  }
  paintLineActing(row, p);
  paintSideCol(i);
  paintRowNotes(i);
}
// The line's own acting, as in a screenplay: in brackets before the words, in a column of its own,
// so it never looks like a range (a range is a tint under its words with its name over them).
// A line without one shows, while it is typed in, a faint "＋演技" over its head to add one.
// Pressed: the acting window, to set, change or take it off.
function paintLineActing(row, p) {
  let lab = row.el.querySelector(":scope > .lineact");
  if (p.kind !== "dialogue") { if (lab) lab.remove(); return; }
  if (!lab) {
    lab = el("span", "lineact");
    lab.tabIndex = 0;
    lab.addEventListener("mousedown", e => { e.preventDefault(); e.stopPropagation(); openLineActing(row, lab); });
    lab.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && !e.isComposing) { e.preventDefault(); openLineActing(row, lab, true); } });
    // Before the words, so Tab goes name, acting, words, as they stand on the screen.
    row.el.insertBefore(lab, row.el.querySelector(":scope > .text"));
  }
  // The whole height of the line answers the hand; what is drawn sits by the words, inside it.
  // Actings put together stand one under another, each pressed on its own.
  const spd = speedOf(row);
  lab.classList.toggle("none", !p.acting && spd === 1);
  lab.textContent = "";
  if (!p.acting && spd === 1) { lab.appendChild(el("span", "in", T`＋演技`)); lab.title = ""; lab.classList.remove("err"); return; }
  const conv = state && state.acting && state.acting.acting;
  const known = !p.acting || !!conv && (conv[p.acting] || actingKnown(p.acting));
  const to = lab.appendChild(el("span", "in"));
  if (p.acting) to.appendChild(actingName(p.acting));
  // Only that it is faster or slower: by how much is told to the hand, and in its window.
  if (spd !== 1) to.appendChild(icon(spd > 1 ? "faster" : "slower", "ic spd"));
  lab.classList.toggle("err", !!conv && !known);
  // Cut short when long: the whole is told to the hand on it.
  lab.title = [conv && !known ? T`演技タグに変換できません` : p.acting, spd !== 1 && T`${spd}倍`].filter(Boolean).join(" · ");
}
// An acting as written, put together or not (得意げに、早口で): one name, its dot the first one's colour.
function actingName(acting) {
  const g = actingGroup(acting) || actingGroup(splitActing(acting)[0]);
  const w = el("span", "acw", acting);
  w.style.setProperty("--acdot", g ? groupDot(g) : "var(--mark)");
  return w;
}
function setLineActing(row, label) {
  const i = rows.indexOf(row);
  // Among chosen lines, every spoken one of them gets it.
  for (const j of [i, ...pickedBesides(i)]) {
    const p = parseRaw(readRow(rows[j]));
    if (p.kind !== "dialogue") continue;
    rows[j].raw = rawFrom("dialogue", p.speaker, p.body, label || null);
    rows[j].dirty = false;
    paintRow(j);
  }
  // Done with them: the chosen lines are let go, with their bar.
  dropPick();
  save();
}
// How fast a line is spoken, times what is usual for its persona. Kept on the row for the moment its
// words are new and nothing is known of them yet.
function speedOf(row, i = rows.indexOf(row)) {
  const ls = lineState(i);
  if (ls && ls.dialogue != null) row.speed = (TL().lines[ls.dialogue] || {}).speed || 1;
  return row.speed || 1;
}
// Set in the same window as the acting, for both are how the line is spoken: its voice is made again.
function speedRow(row) {
  const h = state && state.health, d = h && [h, ...Object.values(h.by_model || {})].flatMap(m => m.params || []).find(d => d.key === "speed");
  if (!d) return null;   // no model at hand takes one
  const p = persona(parseRaw(readRow(row)).speaker), usual = Math.min(d.max, Math.max(d.min, (p && p.speed) || 1));   // 0.1.0 let it go further
  // As far as the persona's own speed leaves room for, on the same steps.
  // Rounded: a hair past a step (0.6000000000000001) and the last step, 1, would be out of reach.
  const at = n => Math.round(n * d.step * 100) / 100, min = at(Math.ceil(d.min / usual / d.step - 1e-6)), max = at(Math.floor(d.max / usual / d.step + 1e-6));
  const r = el("div", "pk-set"), s = el("input", "range"), v = el("span");
  Object.assign(s, { type: "range", min, max, step: d.step, value: speedOf(row) });
  s.setAttribute("aria-label", told(d.label));
  const now = () => Math.round(s.value * 100) / 100;
  const show = () => { v.textContent = T`${now()}倍`; s.style.setProperty("--at", `${100 * (s.value - min) / (max - min)}%`); };
  // Among chosen lines, every spoken one of them gets it.
  const i = rows.indexOf(row), of = [i, ...pickedBesides(i)].map(j => rows[j]).filter(r => parseRaw(r.raw).kind === "dialogue");
  const mixed = of.some(r => speedOf(r) !== speedOf(row));
  let sent = mixed ? null : speedOf(row);
  const put = () => {
    const x = now();
    if (x === sent) return;
    sent = x;
    show();
    tlEdit(number => api("POST", "/api/linespeed", { dialogues: of.map(number).filter(n => n !== null), speed: x }));
  };
  s.oninput = show;
  // A press where it stands is no change to the browser, but makes lines of several speeds one.
  s.onchange = s.onclick = put;
  r.append(el("span", "", told(d.label)), s, v);
  show();
  if (mixed) v.textContent = "—";
  return r;
}
// The window for a line's own acting, under the place it was asked from.
// typing: asked while typing the line, which is typed on at its head after the window closes.
function lineActingPicker(row, r, typing, head, from) {
  hidePlus();
  if ($("selbar").contains(document.activeElement)) document.activeElement.blur();
  selTarget = { row, start: 0, end: 0, rect: r, collapse: true };
  selbar.textContent = "";
  selbar.className = "asking picker";
  selbar.anchor = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  const cur = parseRaw(readRow(row)).acting;
  const after = () => {
    if (from) from.focus();
    else if (typing) { const t = openText(row); t.focus(); placeCaret(t, headLen(t.textContent)); }
    else row.el.classList.remove("focus");
  };
  // Among chosen lines nothing is opened to be typed in after.
  const many = pickedBesides(rows.indexOf(row)).length > 0;
  const done = label => { closeSelbar(true); setLineActing(row, label); if (!many) after(); };
  candidatePicker(selbar, "acting", T`この行全体の演技`, c => done(c.label), cur ? () => done(null) : null, cur,
    { foot: speedRow(row), onFree: q => done(q), onCancel: () => { closeSelbar(true); after(); }, onBack: () => { closeSelbar(true); after(); } });
}
function openLineActing(row, lab, byKey) {
  const typing = row.el.classList.contains("focus");
  if (row.dirty) commitRow(row);
  lineActingPicker(row, (lab.firstElementChild || lab).getBoundingClientRect(), typing, undefined, byKey ? lab : null);
}

// One line at the right of the timeline's head, always there, so nothing moves when it changes:
// the voice software being down, else for the line being edited what is sent or why nothing is,
// else the default gap.
function paintRowNotes() { paintNote(); }
function paintNote() {
  const box = $("tl-note");
  if (!box || !state) return;
  box.className = "tl-note";
  box.textContent = "";
  const h = state.health;
  // One that starts when a voice is asked for is not a fault: the header says it.
  if (h && !h.ok && !h.switchable) {
    box.classList.add("err");
    box.textContent = T`音声エンジンが動いていません（${h.detail}）`;
    return;
  }
  const i = rows.findIndex(r => r.el.classList.contains("focus"));
  const ls = i >= 0 ? lineState(i) : null;
  if (ls && ls.error) {
    box.classList.add("err");
    box.textContent = ls.error;
  } else if (ls && ls.sent) {
    box.appendChild(el("span", "k", T`モデルに送る文`));
    box.appendChild(el("code", "", ls.sent));
  } else {
    // Nothing to say: the place stays empty (how to move a clip is told on the clip itself).
  }
  box.title = box.textContent;
}

function paintSideCol(i) { paintSide1(i, rows[i].el.querySelector(".side")); }
// What stands at the right of a line, in either view.
function paintSide1(i, side) {
  side.textContent = "";
  const p = parseRaw(rows[i].raw);
  if (p.kind !== "dialogue") return;
  if (!plainWords(p.body)) return;   // nothing to say yet: no voice will be made
  if (!personaMissing(p.speaker)) paintTakes(i, side);
  else if (asksVoice(i, p.speaker)) {
    // Where its takes would stand: the way to a voice, once for each who has none, black on the first.
    const b = el("button", "btn ask-voice", T`${p.speaker}の声を作る`);
    b.classList.toggle("main", !rows.slice(0, i).some((r, k) => { const q = parseRaw(r.raw); return q.kind === "dialogue" && asksVoice(k, q.speaker); }));
    b.onclick = async () => {
      if (!persona(p.speaker)) { if (!await api("POST", "/api/personas", { name: p.speaker })) return; await refresh(false); }
      asksFor = p.speaker;
      location.hash = personPage(p.speaker);
    };
    aimRows(b, k => parseRaw(rows[k].raw).speaker === p.speaker);
    side.appendChild(b);
  }
  for (const b of side.querySelectorAll("button, [tabindex]")) b.tabIndex = -1;
}

// The first line with words of one who has no voice.
function asksVoice(i, name) {
  return personaMissing(name) && !rows.slice(0, i).some(r => { const q = parseRaw(r.raw); return q.kind === "dialogue" && q.speaker === name && plainWords(q.body); });
}
// The lines of one whose voice was just changed show it once, back in the script.
function showChanged(name) {
  for (const r of rows) {
    const p = parseRaw(r.raw);
    if (p.kind !== "dialogue" || p.speaker !== name) continue;
    r.el.classList.add("changed");
    setTimeout(() => r.el.classList.remove("changed"), 900);
  }
}

// The take under the hand, and whether it has begun to sound: a cell drawn anew under a hand that
// stays (its take was just chosen) does not sound again.
let handOn = null, handWait = 0;
document.addEventListener("mouseover", e => { if (!e.target.closest(".cell")) handOn = null; });
// Resting on it plays it, leaving stops it; a pass over it on the way elsewhere is silent.
function hearOnHover(c, url, play = () => playUrl(url, c), mine = () => current && current.url === url) {
  c.addEventListener("mouseenter", () => {
    clearTimeout(handWait);
    if (scene || (handOn && handOn.url === url && handOn.begun)) return;
    const on = handOn = { url, begun: false };
    handWait = setTimeout(() => { on.begun = true; if (!(mine() && !audio.paused)) play(); }, 160);
  });
  c.addEventListener("mouseleave", () => {
    clearTimeout(handWait);
    handOn = null;
    if (mine() && !current.kept && !audio.paused) audio.pause();
  });
}
function takeCell(label, url, cls) {
  const c = el("button", `cell ready ${cls || ""}`);
  c.dataset.url = url;
  c.dataset.label = label;
  c.appendChild(el("span", "lbl", label));
  c.appendChild(el("span", "prog"));
  if (heard && !heard.has(url)) c.classList.add("unheard");
  hearOnHover(c, url);
  if (current && current.url === url) { current.el = c; if (!audio.paused) c.classList.add("sounding"); }
  return c;
}

function paintTakes(i, side) {
  const row = rows[i];
  const ls = lineState(i);
  const n = state.takes_per_line;
  const box = el("span", "takes");
  let busyLeft = ls ? ls.generating : 0;
  let failLeft = ls ? ls.failed || 0 : 0;
  const any = ls && ls.takes.some(Boolean);
  const failed = ls && ls.error && !ls.failed;
  // Nothing chosen yet: the first take is what plays and is written out, so it shows as chosen.
  const chosen = ls ? ls.adopted || (ls.takes.find(Boolean) || {}).id : null;
  if (!any && !busyLeft) box.classList.add("pending");
  // Takes made under conditions that no longer hold (another model, voice, setting): faint,
  // heard and chosen like the others, so the line can stay with them or go back to them.
  for (const t of (ls && ls.old_takes) || []) {
    const c = takeCell(T`前`, t.url, `old ${chosen === t.id ? "adopted" : ""}`);
    c.title = (t.seconds ? T`${t.seconds.toFixed(1)}秒　` : "") + T`変える前の声。` + (chosen === t.id ? T`採用中` : T`クリックで採用`);
    c.setAttribute("aria-label", T`変える前の声を採用`);
    c.onclick = () => press(i, t.id);
    box.appendChild(c);
  }
  for (let k = 0; k < n; k++) {
    const t = ls && ls.takes[k];
    let c;
    if (t) {
      c = takeCell(String(k + 1), t.url, chosen === t.id ? "adopted" : "");
      c.title = (t.seconds ? T`${t.seconds.toFixed(1)}秒　` : "") + (chosen === t.id ? T`採用中` : T`クリックで採用`);
      c.setAttribute("aria-label", T`テイク${k + 1}を採用`);
      c.onclick = () => press(i, t.id);
    } else {
      c = el("span", "cell");
      if (busyLeft > 0) {
        busyLeft--;
        c.classList.add("busy");
        c.textContent = "…";
        c.title = T`生成中`;
      } else if (failLeft > 0) {
        // This take failed: it is not tried again by itself, the press asks for it again.
        failLeft--;
        c.classList.add("failed", "ask");
        c.textContent = "!";
        c.title = `${ls.error}\n${T`クリックで作り直す`}`;
        c.onclick = () => api("POST", "/api/generate", { raw: row.raw });
      } else if (!(ls && ls.again) && (any || (ls && ls.generating))) {
        c.classList.add("queued");
        c.textContent = String(k + 1);
        c.title = T`生成待ち`;
      } else {
        c.classList.add(failed ? "failed" : "pending");
        c.textContent = failed ? "!" : String(k + 1);
        c.title = ls && ls.again ? `${ls.error}\n${T`クリックでもう一度生成`}` : ls && ls.error ? ls.error : state.auto ? T`行を離れると生成します` : T`クリックでこの行を生成`;
        if (ls && ls.again || !failed && !state.auto) {
          c.classList.add("ask");
          c.onclick = () => api("POST", "/api/generate", { raw: row.raw });
        }
      }
    }
    box.appendChild(c);
  }
  side.appendChild(box);
  const redo = el("button", "redo");
  redo.appendChild(icon("redo"));
  redo.title = T`採用中のテイクを残して、ほかを作り直す`;
  redo.setAttribute("aria-label", T`採用中以外のテイクを作り直す`);
  redo.disabled = !(ls && ls.key && ls.takes.some(Boolean));
  redo.onclick = () => ls && ls.key && api("POST", "/api/redo", { key: ls.key });
  side.appendChild(redo);
}

// Resting on a take hears it; pressing only adopts it.
async function press(i, id) {
  const ls = lineState(i), row = rows[i];
  if (ls && ls.dialogue !== null && ls.adopted !== id) {
    // Pressing the take already shown as chosen still records it, so a later take cannot take its place.
    ls.adopted = id;
    paintSideCol(i);
    if (view === "text") paintPlainSide();
    paintTimeline();
    const dialogue = (await numbering())(row);
    if (dialogue !== null) await api("POST", "/api/adopt", { dialogue, take: id });
  }
}

// ---------- the scrollbar: marks for lines that wait for takes (orange) or are being made (blue) ----------
function paintMarks() {
  const bar = $("scrollbar");
  bar.querySelectorAll("i").forEach(x => x.remove());
  if ($("view-script").hidden || !state) return;
  const total = editor.scrollHeight || 1;
  const h = bar.clientHeight;
  const thumb = bar.querySelector(".thumb");
  thumb.hidden = total <= editor.clientHeight;
  thumb.style.top = `${(editor.scrollTop / total) * h}px`;
  thumb.style.height = `${Math.min(1, editor.clientHeight / total) * h}px`;
  // Put in all at once at the end: one put in between makes the page be laid out again for each line.
  const near = [], marks = [];
  rows.forEach((row, i) => {
    const ls = lineState(i);
    if (!ls || !ls.key) return;
    const busy = ls.generating > 0;
    const waiting = ls.takes.filter(t => !t).length > (ls.failed || 0);
    const top = row.el.offsetTop - editor.scrollTop;
    if (top > -editor.clientHeight && top < editor.clientHeight * 2) {
      near.push(...ls.takes.filter(Boolean).map(t => t.url), ...(ls.old_takes || []).map(t => t.url));
    }
    if (!busy && !waiting) return;
    const m = el("i", busy ? "busy" : "");
    m.style.top = `${(row.el.offsetTop / total) * h}px`;
    m.style.height = `${Math.max(3, (row.el.offsetHeight / total) * h)}px`;
    marks.push(m);
  });
  bar.append(...marks);
  readAhead(near);
}
// A press on a row beside its words (between its columns): the caret goes into the words at the
// nearest place to the hand, not where the browser would put it (the head of the line).
editor.addEventListener("mousedown", e => {
  const row = e.button === 0 && rows.find(r => r.el === e.target);
  if (!row) return;
  e.preventDefault();
  const t = openText(row);
  const b = t.getBoundingClientRect();
  const x = Math.max(b.left + 13, Math.min(b.right - 1, e.clientX));
  const y = Math.max(b.top + (parseFloat(getComputedStyle(t).paddingTop) || 0) + 4, Math.min(b.bottom - 6, e.clientY));
  let off = offsetAtPoint(t, x, y);
  if (off === null) off = e.clientX < b.left + 13 ? 0 : typedLength(t);
  placeCaret(t, off);
});
// A press on the editor's empty space, below or between lines: the caret goes to the end of the
// nearest line (the last one, below them all), so writing can start wherever the hand is.
editor.addEventListener("mousedown", e => {
  if (e.target !== editor || e.button !== 0) return;
  e.preventDefault();
  closeSelbar();
  let near = null, best = Infinity;
  for (const r of rows) {
    const b = r.el.getBoundingClientRect();
    const d = e.clientY < b.top ? b.top - e.clientY : e.clientY > b.bottom ? e.clientY - b.bottom : 0;
    if (d < best) { best = d; near = r; }
  }
  if (!near) return;
  const t = openText(near);
  placeCaret(t, t.textContent.length);
});
// ---------- whole lines chosen ----------
// A drag of letters that leaves its line for another chooses the lines it passes, whole (as Plate
// and Notion do). What can be done with them comes up beside them, as the bar for chosen letters
// does: duplicate and delete, the same words as the line's own menu, whose items then act on all of
// the chosen lines. Delete does the same from the keyboard; a press elsewhere or Escape lets go.
let rowPick = null;   // {a, b}: the line the drag began on and the one the hand is on
const rowbar = el("div");
rowbar.id = "rowbar";
rowbar.hidden = true;
document.body.appendChild(rowbar);
rowbar.addEventListener("mousedown", e => e.preventDefault());
function pickedRange() {
  if (!rowPick) return null;
  return [Math.min(rowPick.a, rowPick.b), Math.max(rowPick.a, rowPick.b)];
}
function paintPicked(settled) {
  const r = pickedRange();
  rows.forEach((row, i) => row.el.classList.toggle("picked", !!r && i >= r[0] && i <= r[1]));
  if (!r || !settled) { rowbar.hidden = true; return; }
  const n = r[1] - r[0] + 1;
  rowbar.textContent = "";
  const b1 = el("button"); b1.appendChild(icon("copy")); b1.dataset.tip = T`${n} 行を複製`; b1.setAttribute("aria-label", b1.dataset.tip); b1.onclick = () => dupPicked();
  const b2 = el("button", "red"); b2.appendChild(icon("trash")); b2.dataset.tip = T`${n} 行を削除 (Del)`; b2.setAttribute("aria-label", T`${n} 行を削除`); b2.onclick = () => removePicked();
  rowbar.append(b1, b2);
  rowbar.hidden = false;
  placeRowbar();
}
// Below the last chosen line, in the middle of the lines' grey; above the first when there is no room.
function placeRowbar() {
  const r = pickedRange();
  if (!r || rowbar.hidden) return;
  const last = rows[r[1]].el.getBoundingClientRect();
  const ed = editor.getBoundingClientRect();
  const h = rowbar.offsetHeight;
  let top = last.bottom;
  if (top + h > ed.bottom) top = rows[r[0]].el.getBoundingClientRect().top - 6 - h;
  const mid = (last.left + 24 + last.right) / 2;
  rowbar.style.left = `${Math.max(ed.left, Math.min(ed.right - rowbar.offsetWidth, mid - rowbar.offsetWidth / 2))}px`;
  rowbar.style.top = `${Math.max(ed.top, Math.min(ed.bottom - h, top))}px`;
}
// The other chosen lines, when line i is one of them.
function pickedBesides(i) {
  const r = pickedRange();
  if (!r || i < r[0] || i > r[1]) return [];
  const out = [];
  for (let j = r[0]; j <= r[1]; j++) if (j !== i) out.push(j);
  return out;
}
function dropPick() { if (rowPick) { rowPick = null; paintPicked(); } }
// The line at a height on the screen: the one under it, or the nearest.
function rowAtY(y) {
  let best = 0, d = Infinity;
  rows.forEach((r, i) => {
    const b = r.el.getBoundingClientRect();
    const k = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0;
    if (k < d) { d = k; best = i; }
  });
  return best;
}
// The line a drag from line a has reached: another one counts once the hand is at its middle (half a
// line into a tall one), so going just out of a line chooses that line alone.
function rowReached(a, y) {
  const j = rowAtY(y);
  if (j === a) return a;
  const b = rows[j].el.getBoundingClientRect(), into = j < a ? b.bottom - y : y - b.top;
  return into < Math.min(b.height / 2, 23) ? j + Math.sign(a - j) : j;
}
// A drag that has left line a, begun at the letter `from` of it: lines are chosen while the hand is out
// of that line, its letters again when it comes back, so what is chosen is always where the hand is.
// The editor scrolls when the hand nears its top or bottom.
function pickRows(a, e, from) {
  const row = rows[a], text = row.el.querySelector(".text");
  let at = e;
  const follow = () => {
    if (rowAtY(at.clientY) === a) {
      if (rowPick) { editor.inert = false; dropPick(); text.pressing = true; placeCaret(openText(row), from); }
      chooseTo(text, from, at);
      return;
    }
    if (!rowPick) {
      text.pressing = false;
      if (document.activeElement && document.activeElement.closest && document.activeElement.closest("#editor")) document.activeElement.blur();
      getSelection().removeAllRanges();
      closeSelbar();
      // WebKit goes on choosing letters, and would put the caret in the line the hand is over.
      editor.inert = true;
    }
    rowPick = { a, b: rowReached(a, at.clientY) };
    paintPicked();
  };
  follow();
  const timer = setInterval(() => {
    const b = editor.getBoundingClientRect(), y = at.clientY;
    const v = y < b.top + 32 ? -12 : y > b.bottom - 32 ? 12 : 0;
    if (v && rowPick) { editor.scrollTop += v; follow(); }
  }, 30);
  hold(e, { still: true, slack: 0,
    move: ev => { at = ev; follow(); },
    done: () => {
      clearInterval(timer);
      editor.inert = false;
      if (rowPick) { paintPicked(true); return; }
      text.pressing = false;
      requestAnimationFrame(onSelection);
    } });
}
// A chosen line's name or acting: what is picked there goes to all of the chosen lines.
const isPickedHead = t => { const r = pickedRange(), h = t.closest && t.closest(".row > .who, .row > .lineact"); if (!r || !h) return false; const i = rows.findIndex(x => x.el.contains(h)); return i >= r[0] && i <= r[1]; };
const isPickedHandle = t => { const r = pickedRange(), h = t.closest && t.closest(".row .handle"); if (!r || !h) return false; const i = rows.findIndex(x => x.el.contains(h)); return i >= r[0] && i <= r[1]; };
document.addEventListener("mousedown", e => {
  if (!rowPick || rowbar.contains(e.target) || e.target.closest(".menu, .submenu, #pop, #selbar") || isPickedHandle(e.target) || isPickedHead(e.target)) return;
  dropPick();
}, true);
editor.addEventListener("scroll", placeRowbar, { passive: true });
window.addEventListener("resize", placeRowbar);
function removePicked() {
  const r = pickedRange();
  if (!r) return;
  for (const row of rows) commitRow(row);
  const gone = rows.splice(r[0], r[1] - r[0] + 1);
  gone.forEach(g => g.el.remove());
  if (!rows.length) { const nr = makeRow(""); rows.push(nr); editor.appendChild(nr.el); paintRow(0); }
  rowPick = null;
  paintPicked();
  paintThreads();
  save();
}
// The copies go right after the last chosen line, in the same order, and become the chosen ones.
function dupPicked() {
  const r = pickedRange();
  if (!r) return;
  for (const row of rows) commitRow(row);
  let at = r[1];
  for (let k = r[0]; k <= r[1]; k++) {
    const nr = makeRow(rows[k].raw);
    rows.splice(at + 1, 0, nr);
    rows[at].el.after(nr.el);
    at++;
    paintRow(at);
  }
  rowPick = { a: r[1] + 1, b: at };
  paintPicked(true);
  paintThreads();
  save().then(() => { if (rowPick) paintPicked(true); });
}
document.addEventListener("keydown", e => {
  if (!rowPick || $("view-script").hidden) return;
  if (e.target.closest && e.target.closest("input, textarea, [contenteditable]")) return;
  if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); e.stopImmediatePropagation(); removePicked(); }
  else if (e.key === "Escape") dropPick();
}, true);
// Ctrl+A: inside a line, its words first (as anywhere), then, pressed again, every line of the
// script; outside the lines, every line at once.
function pickAll() {
  if (!rows.length) return;
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest("#editor")) document.activeElement.blur();
  getSelection().removeAllRanges();
  closeSelbar();
  rowPick = { a: 0, b: rows.length - 1 };
  paintPicked(true);
}
document.addEventListener("keydown", e => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "a" || e.isComposing || e.shiftKey || e.altKey) return;
  if ($("view-script").hidden || view === "text") return;
  const t = e.target.closest && e.target.closest(".row .text");
  if (t) {
    const sel = getSelection();
    if (typedLength(t) && sel.toString().length < typedLength(t)) return;
  } else if (e.target.closest && e.target.closest("input, textarea, [contenteditable]:not(.text)")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  pickAll();
}, true);
// Chosen lines copied (or cut) as the file has them, as a selection over several lines is.
for (const kind of ["copy", "cut"]) {
  document.addEventListener(kind, e => {
    const r = pickedRange();
    if (!r || $("view-script").hidden || view === "text") return;
    if (e.target.closest && e.target.closest("input, textarea")) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", rows.slice(r[0], r[1] + 1).map(x => lstrip(readRow(x))).join("\n"));
    if (kind === "cut") removePicked();
  });
}

// The marks are painted once a frame however many scroll events come in it.
let marksFrame = 0;
editor.addEventListener("scroll", () => {
  if (!marksFrame) marksFrame = requestAnimationFrame(() => { marksFrame = 0; paintMarks(); });
  if (!$("selbar").contains(document.activeElement)) $("selbar").hidden = true;
}, { passive: true });
window.addEventListener("resize", () => { paintMarks(); paintTimeline(); fitAllLabels(); });
$("scrollbar").addEventListener("mousedown", e => {
  const bar = $("scrollbar");
  const go = ev => {
    const r = bar.getBoundingClientRect();
    editor.scrollTop = ((ev.clientY - r.top) / r.height) * editor.scrollHeight - editor.clientHeight / 2;
  };
  hold(e, { slack: 0, move: go });
});

