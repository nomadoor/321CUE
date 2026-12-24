// ---------- popover and menus ----------
// Every floating window is put here: by the rect it belongs to, below it unless told, on its other
// side when there is no room, and never past the edge of the page.
function place(box, r, { side = "below", align = "left", gap = 4 } = {}) {
  const w = box.offsetWidth, h = box.offsetHeight, edge = 8;
  const fit = (v, size, page) => Math.max(edge, Math.min(page - size - edge, v));
  let left, top;
  if (side === "right") { left = r.right + gap; top = r.top - 4; }
  else if (side === "left") { left = r.left - w - gap; top = r.top - 4; }
  else if (side === "over") { left = r.left; top = r.top; }
  else {
    left = align === "right" ? r.right - w : align === "center" ? (r.left + r.right - w) / 2 : r.left;
    const above = r.top - h - gap, below = r.bottom + gap;
    top = side === "above" ? (above < edge ? below : above) : (below + h > window.innerHeight - edge ? above : below);
  }
  box.style.left = `${fit(left, w, window.innerWidth)}px`;
  box.style.top = `${fit(top, h, window.innerHeight)}px`;
}
const floating = () => !$("pop").hidden || !!document.querySelector(".menu");
function showMenu(r, fill, how) {
  hidePop();
  const menu = el("div", "menu");
  fill(menu);
  document.body.appendChild(menu);
  place(menu, r, how);
  return menu;
}
function showPop(anchor, fill) {
  hidePop();
  const pop = $("pop");
  pop.hidden = false;
  pop.textContent = "";
  fill(pop);
  place(pop, anchor.getBoundingClientRect());
}
function hidePop() {
  $("pop").hidden = true;
  $("pop").classList.remove("pk", "asking", "faces");
  document.querySelectorAll(".menu, .submenu").forEach(m => m.remove());
  document.querySelectorAll(".handle button.held").forEach(b => b.classList.remove("held"));
  document.querySelectorAll(".row.picking, .row.to-change").forEach(r => r.classList.remove("picking", "to-change"));
}
function pressedElsewhere(e) {
  // The acting, reading and sound windows close when the press is anywhere else.
  if (!e.target.closest("#selbar") && !$("selbar").hidden && $("selbar").classList.contains("asking")) {
    closeSelbar(!!(selTarget && selTarget.row.el.contains(e.target)));
  }
  // These open and close their own: a second press on them closes it.
  if (e.target.closest("#pop, .menu, .submenu, #selbar, #p-avatar, #tl-master, #p-vol, .v-sort, #gen, #p-model, #p-words")) return;
  if (floating()) hidePop();
}
document.addEventListener("mousedown", pressedElsewhere);
// The timeline takes its presses for dragging, and no mousedown follows them.
$("timeline").addEventListener("pointerdown", pressedElsewhere, true);
function opt(box, label, fn, extra = {}) {
  const b = el("button", "opt" + (extra.cls ? ` ${extra.cls}` : ""));
  if (extra.avatar) b.appendChild(avatar(extra.avatar));
  b.appendChild(el("span", "name", label));
  if (extra.note) b.appendChild(el("span", "note", extra.note));
  if (extra.hint) b.appendChild(el("span", "hint", extra.hint));
  // One of several to choose from: the place of the tick is kept in all of them.
  if (extra.tick !== undefined) b.insertAdjacentHTML("beforeend", `<span class="hint">${extra.tick ? svg("check") : ""}</span>`);
  if (extra.play !== undefined) b.appendChild(hearMark("play", extra.play));
  if (extra.chev) b.insertAdjacentHTML("beforeend", `<span class="hint">${svg("chev")}</span>`);
  b.onclick = () => fn(b);
  box.appendChild(b);
  return b;
}
function sep(box) { box.appendChild(el("div", "sep")); }

// Who says a line: the same shape as the acting window. The field on top; the people (those in this
// script first), then a scene or a memo; the one moved to with the arrows lit; Enter takes it.
function pickKind(i, from) {
  const row = rows[i];
  // Under the name it changes, wherever it was asked from.
  const anchor = row.el.querySelector(":scope > .who .nm") || row.el.querySelector(":scope > .who");
  showPop(anchor, pop => {
    // Its name and portrait stay shown while the window is open, wherever the hand goes.
    row.el.classList.add("picking");
    pop.classList.add("pk");
    const p = parseRaw(readRow(row));
    const used = new Set(rows.map(r => parseRaw(r.raw)).filter(x => x.kind === "dialogue").map(x => x.speaker));
    const names = [...new Set([...used, ...state.personas.map(x => x.name)])];
    const back = () => { hidePop(); if (from) from.focus(); else placeHead(row); };

    const search = el("label", "pk-search");
    search.innerHTML = svg("search");
    const inp = el("input");
    inp.placeholder = T`名前`;
    search.appendChild(inp);
    const top = el("div", "pk-top");
    top.appendChild(search);
    const bodyEl = el("div", "pk-body");
    // Which lines are changed is said first, over the people: this one, or every one its speaker has
    // in the script. Those lines take the colour of chosen ones while it says so.
    let all = false;
    const same = p.kind === "dialogue" && !pickedBesides(i).length ? linesOf(p.speaker) : [];
    if (same.length > 1) {
      const scope = el("div", "pk-scope");
      scope.setAttribute("role", "group");
      scope.setAttribute("aria-label", T`変更する範囲`);
      const bs = [T`この行だけ`, T`${p.speaker}の${same.length}行すべて`].map((t, k) => {
        const b = el("button", "", t);
        b.onmousedown = e => e.preventDefault();
        b.onclick = () => { all = !!k; paint(); fill(); };
        scope.appendChild(b);
        return b;
      });
      const paint = () => {
        bs.forEach((b, k) => { b.classList.toggle("on", all === !!k); b.setAttribute("aria-pressed", all === !!k); });
        for (const j of same) if (rows[j]) rows[j].el.classList.toggle("to-change", all);
      };
      paint();
      pop.append(scope);
    }
    pop.append(top, bodyEl);

    let items = [], hot = -1;
    const item = (grid, label, fn, o = {}) => {
      const b = el("button", "pk-item" + (o.cur ? " cur" : ""));
      if (o.avatar) b.appendChild(avatar(o.avatar));
      else if (o.mark !== undefined) b.appendChild(el("span", "pk-mark", o.mark));
      b.appendChild(el("span", "pk-label", label));
      if (o.play !== undefined) b.appendChild(hearMark("pk-play", o.play));
      b.onmousedown = e => e.preventDefault();
      b.onclick = fn;
      grid.appendChild(b);
      items.push(b);
      return b;
    };
    const section = title => {
      const sec = el("section", "pk-sec");
      const h = el("div", "pk-head");
      h.textContent = title;
      const g = el("div", "pk-grid");
      sec.append(h, g);
      bodyEl.appendChild(sec);
      return g;
    };
    const make = async q => {
      if (!await api("POST", "/api/personas", { name: q })) return;
      hidePop();
      // The line may stand elsewhere by then.
      const { id } = rows[i];
      await refresh(false);
      const at = rows.findIndex(r => r.id === id);
      if (at >= 0) setKind(at, "dialogue", q, from, all && linesOf(p.speaker));
    };
    const paintHot = () => {
      items.forEach(b => b.classList.toggle("hot", b === items[hot]));
      if (items[hot]) items[hot].scrollIntoView({ block: "nearest" });
    };
    const fill = () => {
      const q = inp.value.trim();
      bodyEl.textContent = "";
      items = [];
      const shown = names.filter(n => !q || n.includes(q));
      const g = shown.length ? section(T`話す人`) : null;
      let cur = -1;
      for (const n of shown) {
        const per = persona(n);
        const isCur = p.kind === "dialogue" && p.speaker === n;
        if (isCur) cur = items.length;
        item(g, n, () => { hidePop(); setKind(i, "dialogue", n, from, all && linesOf(p.speaker)); }, { avatar: n, cur: isCur, play: per ? per.voice_url || null : null });
      }
      if (q && !names.includes(q)) {
        const f = item(bodyEl, T`「${q}」を新規作成`, () => make(q));
        f.classList.add("pk-free");
      }
      if (!q && !all) {
        const k = section(T`その他`);
        item(k, T`場面`, () => { hidePop(); setKind(i, "heading", undefined, from); }, { mark: "#", cur: p.kind === "heading" });
        item(k, T`メモ`, () => { hidePop(); setKind(i, "memo", undefined, from); }, { mark: "//", cur: p.kind === "memo" });
        if (p.kind === "dialogue" && p.speaker) {
          const has = !!persona(p.speaker);
          const f = item(bodyEl, has ? T`${p.speaker}のページを開く` : T`「${p.speaker}」のペルソナを作る`, async () => {
            if (!has) { await make(p.speaker); }
            hidePop();
            location.hash = personPage(p.speaker);
          }, { mark: "" });
          f.classList.add("pk-free");
        }
      }
      hot = q ? 0 : cur;
      paintHot();
    };
    inp.addEventListener("input", fill);
    inp.addEventListener("keydown", e => {
      if (e.isComposing) return;
      if (e.key === "Escape" || (e.key === "Backspace" && !inp.value)) { e.preventDefault(); back(); return; }
      const n = items.length;
      if (!n) return;
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
      if (step) { e.preventDefault(); hot = hot < 0 ? 0 : (hot + step + n) % n; paintHot(); }
      if (e.key === "Enter") { e.preventDefault(); (items[Math.max(0, hot)] || items[0]).click(); }
    });
    fill();
    setTimeout(() => inp.focus());
  });
}
const linesOf = name => rows.flatMap((r, j) => { const p = parseRaw(readRow(r)); return p.kind === "dialogue" && p.speaker === name ? [j] : []; });
// lines: all of the lines to change, when it is not this one or the chosen ones.
async function setKind(i, kind, speaker, from, lines) {
  const row = rows[i];
  const p = parseRaw(readRow(row));
  let body = p.body;
  if (p.kind === "plain" || p.kind === "blank") body = readRow(row);
  if (kind === "dialogue" && !speaker) speaker = p.speaker;
  row.raw = rawFrom(kind, speaker, body, p.kind === "dialogue" ? p.acting : null);
  row.dirty = false;
  paintRow(i);
  // Picked among chosen lines: who speaks changes on every spoken one of them, the kind on every one.
  const others = lines ? lines.filter(j => j !== i) : pickedBesides(i);
  for (const j of others) {
    const q = parseRaw(readRow(rows[j]));
    if (q.kind === "blank" || (kind === "dialogue" && q.kind !== "dialogue")) continue;
    rows[j].raw = rawFrom(kind, kind === "dialogue" ? speaker : undefined, q.kind === "plain" ? readRow(rows[j]) : q.body, q.kind === "dialogue" ? q.acting : null);
    rows[j].dirty = false;
    paintRow(j);
  }
  if (others.length) { dropPick(); await save(); return; }
  if (from) { from.focus(); await save(); return; }
  // The line is opened to be written on, the caret at the end of its words.
  const t = openText(row);
  placeCaret(t, t.textContent.length);
  fitHead(row);
  await save();
}

