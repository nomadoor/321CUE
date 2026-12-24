// ---------- home ----------
function paintHome() {
  redrawn($("home-recent"), recentScripts, () => recentScripts.length ? recentScripts.map(homeCard) : [el("div", "h-empty", T`台本はまだありません`)]);
  // Said only when it cannot speak or is being made ready; its place is kept, so the page does not move.
  const h = state && state.health;
  const b = $("home-backend");
  const bad = h && !h.ok && !h.switchable;
  b.classList.toggle("bad", !!bad);
  b.style.visibility = bad || (h && h.preparing) ? "" : "hidden";
  b.innerHTML = h ? `<b>${esc(h.software)}</b>${esc(h.detail)}` : "…";
}
function homeCard(r) {
  // The same card while it is of the same script: its lines and its count change in it.
  const c = [...$("home-recent").children].find(x => x.dataset.path === r.path) || el("button", "card");
  c.dataset.path = r.path;
  c.textContent = "";
  c.appendChild(el("div", "c-title", stemOf(r.path)));
  for (const [who, text] of r.lines) {
    const l = el("div", "c-line");
    l.appendChild(el("span", "", who));
    l.appendChild(document.createTextNode(text));
    c.appendChild(l);
  }
  const foot = el("div", "c-foot");
  foot.appendChild(el("span", "", dirOf(r.path) || "　"));
  if (r.pending === null || r.pending === undefined) foot.appendChild(el("span", "done", ""));
  else if (r.pending > 0) foot.appendChild(el("span", "pend", T`未生成 ${r.pending}行`));
  else foot.appendChild(el("span", "done", T`生成済み`));
  c.appendChild(foot);
  c.onclick = () => (r.path === currentRel ? (location.hash = "#/") : openScript(r.path));
  return c;
}
// In the folder open now (the open script's), at its top.
$("home-new-script").onclick = () => newScript(scriptDirs.includes(dirOf(currentRel)) ? dirOf(currentRel) : "");
$("home-new-person").onclick = () => askNewPerson($("home-new-person"), null);

// ---------- settings ----------
async function paintSettings() {
  $("set-cleanup-msg").textContent = "";
  paintChoice($("set-kagi"), "on", yesNo(kagiAsBracket));
  paintChoice($("set-theme"), "theme", theme);
  paintChoice($("set-lang"), "lang", LANG);
  const cfg = await loadSettings();
  if (cfg) {
    const tk = $("set-takes");
    if (!tk.childElementCount) {
      for (let n = 1; n <= 8; n++) { const b = el("button", "", String(n)); b.dataset.n = n; tk.appendChild(b); }
      onChoice(tk, "n", async n => { await api("PATCH", "/api/settings", { takes: Number(n) }); paintSettings(); });
    }
    paintChoice(tk, "n", String(cfg.takes));
    paintChoice($("set-nsfw"), "on", yesNo(cfg.nsfw));
    const be = cfg.backend || {};
    paintChoice($("set-manual"), "on", yesNo(cfg.always_manual && cfg.always_manual[be.kind]));
    onChoice($("set-manual"), "on", async on => { await api("PATCH", "/api/settings", { always_manual: { kind: be.kind, on: on === "1" } }); paintSettings(); });
    const out = (be.parts || [be]).find(p => p.kind === "irodori");
    // For a server that costs something each time: nothing to say while there is none.
    $("set-manual").closest(".f").hidden = !out && !(state && state.always_manual);
    if (document.activeElement !== $("set-url")) $("set-url").value = out ? out.url : "";
    // The fake voice is only for trying the screens without a GPU: chosen when starting, never here.
    $("set-url-off").hidden = !out;
    // Said of the outside server alone: the built-in one is started when a voice is made.
    const h = state && state.health;
    const g = out && h && (h.groups.find(([name]) => name === "Irodori-TTS-Server") || [0, h.models, h.ok]);
    $("set-backend").classList.toggle("err", !!g && !g[2]);
    $("set-backend").textContent = be.kind === "mock" ? T`テスト用の仮の声で動いています（起動時の指定）`
      : !g ? "" : g[2] ? T`接続中。ペルソナのモデルで選べます：${g[1].join(T`、`)}`
      : T`接続できません。このサーバーのモデルを使うペルソナは、声を生成できません`;
    const ta = $("set-samples");
    if (document.activeElement !== ta && !ta.dataset.dirty) ta.value = samplesToText(TRIAL_SETS);
    // The scripts' and the personas' folders are typed in, kept on leaving the field,
    // or chosen by its folder button.
    if (!$("set-paths").contains(document.activeElement)) $("set-paths").replaceChildren(...[[T`台本`, "root", cfg.root], [T`ペルソナ`, "personas", cfg.personas]].map(([name, which, path]) => {
      const [field, inp] = folderField(path);
      inp.onkeydown = e => { if (e.isComposing) return; if (e.key === "Enter") inp.blur(); if (e.key === "Escape") { inp.value = path; inp.blur(); } };
      inp.onchange = async () => {
        $("set-paths-msg").textContent = "";
        const r = await send("PATCH", "/api/settings", { [which]: inp.value, untitled: T`無題` });
        if (!r.ok) { $("set-paths-msg").textContent = await said(r); inp.value = path; return; }
        // Another folder of scripts: the sidebar and the open script are all new.
        if (which === "root") location.reload(); else paintSettings();
      };
      const row = el("div", "f"), fv = el("div", "fv");
      fv.append(field);
      row.append(el("div", "fl", name), fv);
      return row;
    }));
  }
  const st = state && state.acting_status;
  $("set-acting").textContent = !st || st.state === "ready" ? ""
    : st.state === "loading" ? T`一覧にない演技の言葉は、準備が終わるまで使えません（${told(st.detail)}）`
    : T`一覧にない演技の言葉は使えません（${told(st.detail)}）`;
}
// What acting can be said depends on the voice software and on 🔞: asked again after a change.
function forgetPalettes() { for (const k of Object.keys(palettes)) delete palettes[k]; }
async function setBackend(body) {
  $("set-url-msg").textContent = "";
  const r = await send("PATCH", "/api/settings", { backend: body });
  if (!r.ok) { $("set-url-msg").textContent = await said(r); return; }
  forgetPalettes();
  paintSettings();
}
$("set-url-save").onclick = () => setBackend({ kind: "irodori", url: $("set-url").value.trim() });
$("set-url-off").onclick = () => setBackend({ kind: "speech" });
$("set-url").addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) $("set-url-save").click(); });
onChoice($("set-theme"), "theme", setTheme);
onChoice($("set-lang"), "lang", async l => {
  if (l === LANG) return;
  // The field just left is being saved.
  while (sending.size) await Promise.allSettled([...sending]);
  localStorage.setItem("cue.lang", l);
  sessionStorage.setItem("cue.settings", "1");
  location.reload();
});
// Back in the settings, now in the other language.
addEventListener("load", () => { if (sessionStorage.getItem("cue.settings")) { sessionStorage.removeItem("cue.settings"); openSettings(); } });
onChoice($("set-kagi"), "on", on => {
  kagiAsBracket = on === "1";
  localStorage.setItem("cue.kagi", on);
  paintSettings();
});
onChoice($("set-nsfw"), "on", async on => {
  await api("PATCH", "/api/settings", { nsfw: on === "1" });
  forgetPalettes();
  paintSettings();
});
$("set-samples").oninput = () => { $("set-samples").dataset.dirty = "1"; $("set-samples-msg").textContent = ""; };
// Kept when the field is left, as every other setting is kept the moment it is changed.
$("set-samples").onchange = async () => {
  const sets = textToSamples($("set-samples").value);
  if (!sets.length) { $("set-samples-msg").textContent = T`サンプルセリフが1つもないため、保存していません`; return; }
  const r = await send("PATCH", "/api/settings", { samples: sets });
  if (!r.ok) { $("set-samples-msg").textContent = await said(r); return; }
  delete $("set-samples").dataset.dirty;
  paintSettings();
};
$("set-samples-reset").onclick = async () => {
  if (!confirm(T`サンプルセリフを既定の5組に戻しますか？`)) return;
  await api("PATCH", "/api/settings", { samples: [] });
  delete $("set-samples").dataset.dirty;
  paintSettings();
};
$("set-cleanup").onclick = async () => {
  // What would go is counted first and told before anything is taken away.
  const pre = await send("POST", "/api/cleanup?dry=true");
  if (!pre.ok) { $("set-cleanup-msg").textContent = await said(pre); return; }
  const n = await pre.json();
  if (!n.files) { $("set-cleanup-msg").textContent = T`削除できるテイクはありません`; return; }
  const mb = b => `${(b / 1e6).toFixed(1)} MB`;
  if (!confirm(T`採用していないテイク ${n.takes}本（${mb(n.bytes)}）を削除しますか？\n採用中のテイクと、今のセリフのテイクは残ります。削除すると元に戻せません。`)) return;
  const r = await send("POST", "/api/cleanup");
  if (!r.ok) { $("set-cleanup-msg").textContent = await said(r); return; }
  const x = await r.json();
  $("set-cleanup-msg").textContent = T`テイク ${x.takes}本を削除しました（${mb(x.bytes)}）`;
};
// Ends 321CUE. In its own window the × calls it, and there is no button for it here.
$("set-quit").closest(".f").hidden = !!window.ipc;
$("set-quit").onclick = () => leave();
// `again`: opened again at once, as the version put in its place meanwhile.
async function leave(again) {
  const stay = () => { if (window.ipc) window.ipc.postMessage("stay"); };
  refused = false;
  // Whatever is being typed is kept: a field is saved when it is left.
  try {
    if (document.activeElement) document.activeElement.blur();
    for (const r of rows) if (r.dirty) commitRow(r);
    if (view === "text") savePlain();
    await tlQueue;
    await saving;
    if (unsent) refused = true;
    await personSaving;
    while (sending.size) await Promise.allSettled([...sending]);
  } catch { refused = true; }
  if (refused && !confirm(T`保存できなかった変更があります。321CUE を終了しますか？`)) { stay(); return; }
  if (state && state.lines_generating && !confirm(T`生成中のテイクは保存されません。321CUE を終了しますか？`)) { stay(); return; }
  const r = await send("POST", `/api/quit${again ? "?again=true" : ""}`).catch(() => null);
  if (!r || !r.ok) { $("set-quit-msg").textContent = T`終了できませんでした`; stay(); return; }
  es.close();
  for (const n of document.body.children) n.inert = true;
  $("ended").hidden = false;
}
// ---------- a newer 321CUE ----------
let newer = null, updating = false;
function paintUpdate(doing) {
  $("to-update").hidden = !newer;
  $("set-changes").hidden = !newer;
  $("to-update").querySelector(".name").textContent = $("to-update").ariaLabel = doing || T`アップデート`;
  $("to-update").dataset.tip = $("set-update").textContent = doing || (newer ? T`${newer} にアップデート` : T`アップデートを確認`);
  $("to-update").disabled = $("set-update").disabled = !!doing;
}
// Asked at each start, in silence, and by its button. Not `send`: 321CUE does not wait for GitHub to end.
async function askUpdate() {
  $("set-update-msg").textContent = "";
  const r = await request("POST", "/api/update/ask").catch(() => null);
  if (r && r.ok) newer = await r.json();
  paintUpdate();
  $("set-update-msg").textContent = newer ? "" : !r ? T`321CUE から返事がありません` : r.ok ? T`最新です` : await said(r);
}
async function update() {
  if (updating || !confirm(T`321CUE ${newer} にアップデートしますか？\nダウンロードが終わると、321CUE を開き直します。`)) return;
  updating = true;
  $("set-update-msg").textContent = "";
  paintUpdate(T`ダウンロード中`);
  const far = setInterval(async () => {
    const s = await getJson("/api/update").catch(() => null);
    if (updating && s) paintUpdate(T`ダウンロード中 ${s.percent}%`);
  }, 400);
  const r = await request("POST", "/api/update").catch(() => null);
  clearInterval(far);
  updating = false;
  paintUpdate(r && r.ok ? T`開き直しています` : "");
  if (r && r.ok) { await leave(true); if ($("ended").hidden) paintUpdate(); return; }
  const why = r ? await said(r) : T`321CUE から返事がありません`;
  $("set-update-msg").textContent = why;
  if ($("view-settings").hidden) flash(why, 8000);
}
$("to-update").onclick = update;
$("set-update").onclick = () => (newer ? update() : (paintUpdate(T`確認しています`), askUpdate()));
getJson("/api/update").then(s => {
  $("set-version").textContent = s.version;
  $("set-update").hidden = !s.can;
  if (s.can) askUpdate();
}).catch(() => {});

// 生成: makes what waits now: the lines not yet sent (the one being written, in auto too) and, in
// manual, every line waiting. ▾ chooses how: 自動 or 手動.
function paintGen() {
  if (!state) return;
  const typed = rows.some(r => r.dirty);
  const n = state.auto ? 0 : state.lines_waiting + state.lines.filter(l => l.again && l.takes.some(t => !t)).length;
  $("gen-go").querySelector("span").textContent = state.auto ? T`自動生成` : n ? T`生成 ${n}行` : T`生成`;
  $("gen-go").disabled = !state.auto && !typed && !n;
  $("gen-go").dataset.tip = state.auto ? T`行を離れると生成します。クリックすると、入力中の行もすぐに生成します` : T`クリックで生成`;
}
$("gen-go").onclick = async () => {
  const open = floating();
  hidePop();
  if (state.auto && !rows.some(r => r.dirty)) { if (!open) $("gen-mode").click(); return; }   // nothing to make now: 自動 or 手動
  for (const r of rows) if (r.dirty) commitRow(r);
  await saving;
  if (!state.auto) await api("POST", "/api/generate", {});
  paintGen();
};
// The one black button is the next step of the script: a voice for who has none, the takes, the whole
// heard through, the file. What cannot be done yet is faint.
let heardWhole = "";   // the takes and their places, as last heard from first to last
const wholeOf = items => items.map(x => `${x.url}@${x.start.toFixed(1)}`).join();
const waitsTake = i => { const l = lineState(i); return !!l && !!l.key && !l.generating && l.takes.filter(t => !t).length > (l.failed || 0); };
function nextStep(items) {
  if (!items.length) return "";
  if (items.some(x => personaMissing(x.speaker))) return "voice";
  if (state.lines_waiting || state.lines_generating) return state.auto || !state.lines_waiting ? "" : "gen";
  return !items.some(x => x.url) ? "" : heardWhole === wholeOf(items) ? "export" : "hear";
}
function paintNext() {
  const items = layoutTimeline(), next = nextStep(items), some = items.some(x => x.url);
  for (const [id, step] of [["gen-go", "gen"], ["gen-mode", "gen"], ["tl-play", "hear"], ["export", "export"]]) $(id).classList.toggle("main", next === step);
  $("export").disabled = !some && !(state.timeline && state.timeline.sounds.length);
}
// Resting on a button lights the lines it is about, before it is pressed; the others go faint.
let aimWait = 0;
function aimRows(b, about) {
  const off = () => { clearTimeout(aimWait); editor.classList.remove("aimed"); for (const r of rows) r.el.classList.remove("aim"); };
  b.addEventListener("mouseenter", () => {
    off();
    if (b.disabled) return;
    aimWait = setTimeout(() => {
      const on = rows.filter((r, i) => parseRaw(r.raw).kind === "dialogue" && about(i));
      if (!on.length || !b.isConnected) return;
      for (const r of on) r.el.classList.add("aim");
      editor.classList.add("aimed");
    }, 120);
  });
  b.addEventListener("mouseleave", off);
  b.addEventListener("click", off);
}
const hasTake = i => !!durOf(lineState(i), "").url;
aimRows($("gen-go"), waitsTake);
aimRows($("export"), hasTake);
$("gen-mode").onclick = () => {
  if (floating()) { hidePop(); return; }
  showMenu($("gen").getBoundingClientRect(), menu => {
    for (const [on, label, note] of [[true, T`自動`, T`行を離れたときに生成`], [false, T`手動`, T`「生成」を押したときに生成`]]) {
      const b = opt(menu, label, async () => { hidePop(); await api("POST", "/api/auto", { on }); }, { note, tick: state.auto === on });
      if (on && state.always_manual) { b.disabled = true; b.title = T`設定で「常に手動で生成」がオンになっています`; }
    }
  }, { align: "right" });
};
onChoice($("set-mode"), "auto", on => api("POST", "/api/auto", { on: on === "1" }));

// ---------- 書き出し: a window that shows what is written where, then writes it ----------
// One file (the mix), or the files apart (each line's voice and the timeline files that place them
// and the sounds), to a folder on this computer kept for each script.
const exportWin = { split: false, dir: "" };
function paintExport() {
  const split = exportWin.split;
  paintChoice($("ex-kind"), "split", yesNo(split));
  $("ex-kind-note").textContent = split ? T`行ごとの音声と、タイムライン（音量とフェードは含まれません）` : T`すべてをまとめた1本の音声`;
  const dest = $("ex-dest");
  dest.textContent = "";
  const [field, inp] = folderField(exportWin.dir);
  inp.id = "ex-dir";
  inp.oninput = () => { exportWin.dir = inp.value; $("ex-msg").textContent = ""; };
  dest.appendChild(field);
  // What goes in: the spoken lines with a voice, those left out, and the sounds.
  const spoken = state ? state.lines.filter(l => l.kind === "dialogue" && plainWords(parseRaw(l.raw).body).trim()) : [];
  const none = spoken.filter(l => !l.adopted && !(l.takes || []).some(Boolean)).length;
  const sounds = state && state.timeline ? state.timeline.sounds.length : 0;
  $("ex-what").textContent = T`セリフ ${spoken.length - none}行` + (none ? T`（音声のない${none}行は書き出されません）` : "") + (sounds ? T`、効果音 ${sounds}個` : "");
}
$("export").onclick = async () => {
  const r = await fetch("/api/export");
  if (r.ok) { const x = await r.json(); exportWin.split = x.split; exportWin.dir = x.dir; }
  $("ex-msg").textContent = "";
  paintExport();
  openModal($("view-export"));
};
onChoice($("ex-kind"), "split", v => {
  exportWin.split = v === "1";
  $("ex-msg").textContent = "";
  paintExport();
});
$("ex-go").onclick = async () => {
  const b = $("ex-go");
  const msg = $("ex-msg");
  msg.textContent = "";
  b.disabled = true;
  try {
    const write = replace => send("POST", "/api/export", { ...exportWin, replace });
    let res = await write(false);
    if (res.status === 409) {
      if (!confirm(T`${await said(res)}。置き換えますか？`)) return;
      res = await write(true);
    }
    if (!res.ok) { msg.textContent = await said(res); return; }
    const x = await res.json();
    const left = [x.missing.length && T`音声のない${x.missing.length}行`, x.missing_sounds.length && T`ファイルが見つからない音${x.missing_sounds.length}個`].filter(Boolean);
    const miss = left.length ? T`（${left.join(T`と、`)}を除く）` : "";
    closeModal($("view-export"));
    flashAct(T`${x.lines - x.missing.length}行を書き出しました${miss}：${exportWin.split ? x.dir : x.path}`, T`フォルダを開く`, () => api("POST", "/api/reveal"));
  } finally {
    b.disabled = false;
  }
};

