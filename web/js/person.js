// ---------- portraits: an image if one was put, else a pattern made from the voice ----------
const patternCache = new Map();
// Loudness over time. Decoding only reads the file; nothing plays.
async function voiceShape(url) {
  if (patternCache.has(url)) return patternCache.get(url);
  const job = (async () => {
    try {
      const buf = await (await fetch(url)).arrayBuffer();
      const ctx = new OfflineAudioContext(1, 1, 22050);
      const a = await ctx.decodeAudioData(buf);
      const x = a.getChannelData(0);
      const n = 64, step = Math.max(1, Math.floor(x.length / n));
      const rms = [];
      for (let k = 0; k < n; k++) {
        let e = 0;
        for (let i = k * step; i < Math.min(x.length, (k + 1) * step); i++) e += x[i] * x[i];
        rms.push(Math.sqrt(e / step));
      }
      const peak = Math.max(...rms) || 1;
      return rms.map(v => v / peak);
    } catch { return null; }
  })();
  patternCache.set(url, job);
  return job;
}
// A ring of bars from the voice's loudness, in the persona's colour. No voice: a quiet grey ring.
function paintPortrait(box, name, image, voice, initial) {
  const key = `${name}|${image}|${voice}|${initial}|${isDark()}|${colorIndex(name)}`;
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.textContent = "";
  box.style.background = "";
  if (image) {
    // The picture stands on the persona's colour.
    box.style.background = colorOf(name)[0];
    const img = el("img");
    img.src = image;
    img.alt = name;
    box.appendChild(img);
    box.voice = { name, draw: null, shape: null };
    return;
  }
  const cv = el("canvas");
  cv.width = cv.height = 360;
  box.appendChild(cv);
  const g = cv.getContext("2d");
  const [bg, fg] = colorOf(name);
  let h = 7;
  for (const c of name) h = (h * 31 + c.codePointAt(0)) >>> 0;
  const draw = rms => {
    g.clearRect(0, 0, 360, 360);
    g.fillStyle = isDark() ? "#202020" : "#f4f4f4";
    g.fillRect(0, 0, 360, 360);
    const n = 72;
    g.save();
    g.translate(180, 180);
    g.lineCap = "round";
    for (let k = 0; k < n; k++) {
      const v = rms ? rms[Math.floor((k / n) * rms.length)] : 0.25 + 0.15 * Math.sin(k * 0.9 + (h % 7));
      const jitter = ((h >> (k % 24)) & 7) / 40;
      const len = 30 + (v + jitter) * 70;
      const ang = (k / n) * Math.PI * 2;
      g.strokeStyle = rms ? (k % 2 ? fg : bg) : (isDark() ? "#3a3a3a" : "#cfcfcf");
      g.globalAlpha = rms ? 0.85 : 0.7;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(Math.cos(ang) * 46, Math.sin(ang) * 46);
      g.lineTo(Math.cos(ang) * (46 + len), Math.sin(ang) * (46 + len));
      g.stroke();
    }
    g.globalAlpha = 1;
    g.fillStyle = isDark() ? "#181818" : "#fff";
    g.beginPath();
    g.arc(0, 0, initial ? 42 : 30, 0, Math.PI * 2);
    g.fill();
    if (initial) {
      g.fillStyle = rms ? fg : "#999";
      g.font = "500 34px " + getComputedStyle(document.body).fontFamily;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText([...name][0] || "?", 0, 2);
    }
    g.restore();
  };
  draw(null);
  box.voice = { name, draw, shape: null };
  if (voice) voiceShape(voice).then(sh => { if (sh && box.dataset.key === key) { box.voice.shape = sh; draw(sh); } });
}

// While a persona's voice sounds (its trial lines, candidates, its voice), its ring of bars moves
// with the loudness of what is heard; a picture grows a little instead.
const envelopes = new Map();   // url -> Promise<Float32Array | null>: loudness every 20 ms, 0..1
function envelopeOf(url) {
  if (envelopes.has(url)) return envelopes.get(url);
  const job = (async () => {
    try {
      const a = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await (await fetch(url)).arrayBuffer());
      const x = a.getChannelData(0), step = Math.round(a.sampleRate * 0.02);
      const out = new Float32Array(Math.ceil(x.length / step));
      for (let k = 0; k < out.length; k++) {
        let e = 0;
        for (let i = k * step; i < Math.min(x.length, (k + 1) * step); i++) e += x[i] * x[i];
        out[k] = Math.sqrt(e / step);
      }
      const peak = out.reduce((m, v) => Math.max(m, v), 0) || 1;
      return out.map(v => v / peak);
    } catch { return null; }
  })();
  envelopes.set(url, job);
  return job;
}
function personaOfUrl(url) {
  const m = decodeURIComponent(url || "").match(/^\/personas\/(.+?)(?:\.trial\/|\.candidates\/|\.wav)/);
  return m ? m[1] : null;
}
let speaking = null;   // {name, env}
function paintSpeaking() {
  const now = current && !audio.paused ? personaOfUrl(current.url) : null;
  if (!now) {
    if (speaking) {
      for (const b of document.querySelectorAll(".pic")) if (b.voice && b.voice.draw && b.voice.name === speaking.name) b.voice.draw(b.voice.shape);
      document.querySelectorAll(".pic.speaking").forEach(b => b.classList.remove("speaking"));
      speaking = null;
    }
    return;
  }
  if (!speaking || speaking.name !== now || speaking.url !== current.url) {
    speaking = { name: now, url: current.url, env: null };
    const me = speaking;
    envelopeOf(current.url).then(e => { me.env = e; });
  }
  const e = speaking.env;
  const level = e ? e[Math.min(e.length - 1, Math.floor(audio.currentTime / 0.02))] || 0 : 0;
  for (const b of document.querySelectorAll(".pic")) {
    if (!b.voice || b.voice.name !== now) continue;
    if (!b.voice.draw) { b.classList.add("speaking"); continue; }
    const sh = b.voice.shape;
    if (!sh) continue;
    // Each bar breathes with the loudness, the louder parts of the voice more.
    const t = audio.currentTime * 6;
    b.voice.draw(sh.map((v, k) => v * (0.55 + level * (0.7 + 0.3 * Math.sin(t + k * 0.7)))));
  }
}

// Lines to try a voice with. A man saying a woman's lines sounds wrong, so they come in sets;
// ふつう avoids endings that tell sex or age. The first line is what candidates read.
let TRIAL_SETS = [
  ["ふつう", [["普段の声で", "おはよう、今日は雨だって"], ["声をひそめて", "ねえ、誰かいる？"], ["大声で、怒って", "もう、いい加減にして"]]],
  ["女性", [["普段の声で", "ねえ、聞いて。駅前に新しいカフェができてたの"], ["声をひそめて", "ちょっと、静かにしてよ"], ["大声で、怒って", "もう知らないんだから！"]]],
  ["男性", [["普段の声で", "よう、待たせたな。腹減ったし、何か食おうぜ"], ["声をひそめて", "おい、誰か来るぞ"], ["大声で、怒って", "ふざけるなよ！"]]],
  ["子ども", [["普段の声で", "見て見て！ あのね、お店ができてたんだよ"], ["声をひそめて", "しーっ、ないしょだよ"], ["大声で、怒って", "もう、やだやだ！"]]],
  ["年配", [["普段の声で", "おや、いらっしゃい。今日はいい天気じゃのう"], ["声をひそめて", "ここだけの話じゃがな"], ["大声で、怒って", "こら、何をしとるか！"]]],
];
// The sets kept in the settings replace these defaults once loaded.
let appSettings = null;
async function loadSettings() {
  try {
    appSettings = await getJson("/api/settings");
    if (Array.isArray(appSettings.samples) && appSettings.samples.length) TRIAL_SETS = appSettings.samples;
  } catch (_) {}
  return appSettings;
}
function samplesToText(sets) {
  return sets.map(([name, lines]) => [`# ${name}`, ...lines.flatMap(([d, t]) => [`> ${d}`, t])].join("\n")).join("\n\n");
}
function textToSamples(text) {
  const sets = [];
  let dir = "";
  for (const raw of text.split("\n")) {
    const l = raw.trim();
    if (!l || l.startsWith("//")) continue;
    if (/^[#＃]/.test(l)) { sets.push([l.replace(/^[#＃]\s*/, ""), []]); dir = ""; continue; }
    if (/^[>＞]/.test(l)) { dir = l.replace(/^[>＞]\s*/, ""); continue; }
    if (!sets.length) sets.push(["ふつう", []]);
    sets[sets.length - 1][1].push([dir, l.replace(/^[@＠]\S*\s+/, "")]);
  }
  return sets.filter(s => s[0] && s[1].length);
}
function setOf(sample) {
  return TRIAL_SETS.find(([, lines]) => lines[0][1] === sample) || null;
}

// ---------- the persona list, like a character select ----------
let selectedPerson = null;
const peopleLook = tilesLook($("pl-look"), $("tiles"), "people", [["name", "名前"], ["changed", "更新した日"]], () => paintPeople());
function paintPeople() {
  if (!state) return;
  const box = $("tiles");
  $("pl-count").textContent = `${state.personas.length}人`;
  if (!selectedPerson || !persona(selectedPerson)) selectedPerson = state.personas[0] ? state.personas[0].name : null;
  const keep = new Map([...box.querySelectorAll(".tile[data-name]")].map(c => [c.dataset.name, c]));
  box.textContent = "";
  const all = [...state.personas].sort(peopleLook.sort === "changed" ? (a, b) => (b.changed || 0) - (a.changed || 0) : (a, b) => byName(a.name, b.name));
  for (const p of all) {
    // A box pressed to open, not a button, as it holds a button of its own (play).
    const t = keep.get(p.name) || Object.assign(el("div", "tile"), { tabIndex: 0 });
    t.setAttribute("role", "button");
    t.onkeydown = e => { if (e.key === "Enter" && e.target === t) t.click(); };
    t.dataset.name = p.name;
    // The model refused this voice when a line was made: marked until the persona changes.
    t.className = p.refused ? "tile refused" : "tile";
    if (!t.firstChild) t.innerHTML = `<span class="pic"></span><span class="t-name"></span><span class="t-when"></span>`;
    t.querySelector(".t-when").textContent = dayOf(p.changed);
    paintPortrait(t.querySelector(".pic"), p.name, p.image_url, p.voice_url, false);
    t.querySelector(".t-name").textContent = p.name;
    t.onclick = () => { location.hash = personPage(p.name); };
    // Heard without opening: the button on its picture, there while the hand is on it.
    // Kept while the voice is the same, so a drawing again does not take it from under the hand.
    let pb = t.querySelector(".pic > .pb");
    if (pb && pb.dataset.url !== p.voice_url) { pb.remove(); pb = null; }
    if (!pb && p.voice_url) t.querySelector(".pic").appendChild(playButton(p.voice_url, "声を再生"));
    box.appendChild(t);
  }
  const add = el("button", "tile add");
  add.innerHTML = `<span class="pic">${svg("plus")}</span><span class="t-name">新しいペルソナ</span>`;
  add.onclick = () => newPerson();
  box.appendChild(add);
}
async function duplicatePerson(name) {
  const r = await send("POST", personApi(name, "duplicate"));
  if (!r.ok) { flash(await r.text()); return; }
  const x = await r.json();
  await refresh(false);
  location.hash = personPage(x.name);
}

// ---------- persona page ----------
let personName = null;
let person = null;
// Why the last press on 声を作る made nothing; it stays until something is written or pressed.
let makeError = "";
// Whether the voices to choose from are out; null until pressed: then only while there is none yet.
let changing = null;
const casting = p => changing ?? !p.voice_url;
// The candidate the persona has on, to be heard in it before it is made its voice; and which of its
// lines the candidates speak.
let worn = null, lineAt = 0;
// Came from a line of the script to have a voice: once it is had, or on 戻る, back to that script.
let fromScript = false;
const wornBy = p => p.candidates.find(c => c.seed === worn && c.seed !== p.chosen) || null;
// Which way a voice is had, by persona.
const personHow = new Map();
async function openPerson(name) {
  personName = name;
  changing = worn = null;
  lineAt = 0;
  makeError = "";
  await savePersonFields();
  if (personName !== name) return;
  const res = await fetch(personApi(name));
  if (res.status === 404) {
    const ok = confirm(`「${name}」というペルソナはありません。作成しますか？`);
    if (!ok) { history.back(); return; }
    if (!await api("POST", "/api/personas", { name })) return;
    await refresh(false);
    return openPerson(name);
  }
  const got = await res.json();
  if (personName !== name) return;
  person = got;
  paintPerson(true);
  if (personName === name && location.hash.startsWith("#/person/")) for (const v of ["script", "person", "home", "people", "folder"]) $(`view-${v}`).hidden = v !== "person";
  // Just made: the caret in its name, the whole name chosen, to be written over.
  if (nameOnOpen === name) {
    nameOnOpen = null;
    const n = $("p-name");
    n.focus();
    const r = document.createRange();
    r.selectNodeContents(n);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }
}
// What the persona's own model takes. The backend says it for every model it offers, so it is
// known before the server is started with that model.
const modelInfo = (h, m) => {
  m = m || (h && h.models[0]);
  return (h && h.by_model && h.by_model[m]) || (h && h.ok ? h : null);
};
const INPUT_WHY = info => info ? null : "音声エンジンに接続していないため、表示できません";
function paintPerson(fillInputs) {
  const p = person;
  const h = state && state.health;
  // A voice and its model go together: the page tells the voice's; another is chosen where voices
  // are made, for the next ones.
  const mine = casting(p) ? p.cast_model : p.model;
  const info = modelInfo(h, mine);
  const inputs = (info && info.inputs) || {};
  // Painted again whenever the server tells of a change: what the hand is in is left as it is.
  if (document.activeElement !== $("p-name")) $("p-name").textContent = p.name;
  // Where it is kept is said only to the hand resting on its name; changes are saved at once, unsaid.
  $("p-name").title = `personas/${p.name}.json`;
  paintFace();
  // model
  const models = h ? h.models : [];
  const sel = $("p-model");
  const chosen = mine || models[0] || "";
  const opts = models.includes(chosen) || !chosen ? models : [...models, chosen];
  // Known, but its server does not answer; or a model nobody here has.
  const off = new Set((h && h.groups || []).filter(([, , up]) => !up).flatMap(([, ms]) => ms));
  const can = m => models.includes(m) && !off.has(m);
  const missing = "（使用できません）";
  sel.dataset.chosen = chosen;
  sel.models = opts.map(m => [m, can(m) ? m : m + missing]);
  // The model chooses the software that makes the voice: grouped by it, and named beside it.
  const has = h && h.groups ? h.groups.filter(([, ms]) => ms.length) : [];
  const groups = has.length > 1 ? has : null;
  sel.groups = groups;
  const by = groups && (groups.find(([, ms]) => ms.includes(chosen)) || [])[0];
  const called = `<span>${esc(opts.length ? (can(chosen) ? chosen : chosen + missing) : "音声エンジンに未接続")}</span>${by ? `<span class="by">${esc(by)}</span>` : ""}`;
  sel.innerHTML = called + svg("chev");
  sel.setAttribute("aria-label", `声を作るモデル：${chosen}`);
  sel.dataset.tip = "声を作るモデル";
  $("p-model-name").innerHTML = called;
  sel.disabled = !opts.length;
  // reference voice
  const why = INPUT_WHY(info);
  // caption
  const capOff = !!(info && !inputs.voice_caption);
  // The persona stays where it is and speaks; only what is beside it changes.
  $("p-cast").hidden = !casting(p);
  $("p-usual").hidden = casting(p);
  $("p-change").style.visibility = casting(p) ? "hidden" : "";
  $("p-change").textContent = p.voice_url ? "声を変える" : "声を作る";
  $("p-change").classList.toggle("again", !!p.voice_url);
  // One way or the other: the switch changes all that is under it.
  const how = capOff ? "audio" : personHow.get(p.name) || (p.voice_file ? "audio" : "words");
  for (const b of $("p-how").children) {
    const on = b.dataset.how === how;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on);
    b.toggleAttribute("aria-disabled", capOff && !on);
    b.dataset.tip = capOff && !on ? "このモデルでは、テキストから声を作れません" : "";
  }
  $("p-by-words").hidden = how !== "words";
  $("p-by-audio").hidden = how !== "audio";
  const act = $(how === "words" ? "p-make" : "p-own-swap");
  if (act.previousElementSibling !== sel) act.before(sel);
  $("p-caption").disabled = capOff;
  if (fillInputs) {
    $("p-caption").value = p.voice_caption;
    markVoiceWords();
    // Its tab lit for the kind in view, now that the page is laid out.
    const pb = $("p-words").querySelector(".pk-body");
    if (pb) requestAnimationFrame(() => pb.dispatchEvent(new Event("scroll")));
  }
  paintMake();
  const lines = p.used.reduce((n, x) => n + x.lines, 0);
  paintPrep($("p-prep"), h);
  $("p-model-state").textContent = !h || h.preparing || !can(chosen) ? "" : h.loaded === chosen ? "読み込み済み" : "声を作るときに読み込みます";
  const refused = (persona(p.name) || {}).refused;
  $("p-voice-note").textContent = refused ? `このモデルでは、この声を使えませんでした（${refused}）` : "";
  // One row under the box: why there is no voice, else what the voices below are.
  const wrong = makeError || (h && h.preparing ? "" : p.error || why || "");
  $("p-error").textContent = $("p-error").title = wrong || (capOff ? "このモデルでは、テキストから声を作れません" : "");
  // The step after choosing says whose voice it becomes, and how far that reaches.
  const on = wornBy(p);
  $("p-take").textContent = `${p.name}の声にする`;
  $("p-take").disabled = !on;
  $("p-take").classList.toggle("again", !on);
  $("p-reach").textContent = !on ? "" : [on.model !== p.model && `モデルも ${on.model} になります`, lines && `台本の${lines}行が、この声になります`].filter(Boolean).join("　");
  // parameters the model declares
  const pb = $("p-params");
  const holding = !!pb.querySelector(".fld.dragging, .fld.editing");
  if (!holding) pb.textContent = "";
  const params = holding ? [] : info && info.params ? info.params : [];
  if (!holding && !params.length) pb.appendChild(el("div", "note", why || "このモデルに調整できる項目はありません"));
  for (const d of params) {
    const set = p.params && p.params[d.key] !== undefined;
    const v = set ? p.params[d.key] : d.default;
    // The same field as the timeline's level: dragged sideways (Shift finer) or pressed to type;
    // the arrow beside it puts the default back. Its range is in the hint.
    const r = el("div", "param");
    r.appendChild(el("span", "", d.label));
    const dec = d.step < 1 ? String(d.step).split(".")[1].length : 0;
    const f = numField({ k: d.key, value: v, min: d.min, max: d.max, step: d.step, dec, unit: "" }, () => {},
      async x => { await api("PATCH", personApi(p.name), { params: { [d.key]: x } }); reloadPerson(); });
    f.dataset.tip = `${d.label} · ${fmtParam(d.min, d)}〜${fmtParam(d.max, d)}、既定 ${fmtParam(d.default, d)} · 左右にドラッグで変更（Shift で微調整）、クリックで入力`;
    f.classList.toggle("set", set);
    const reset = el("button", "tb sm");
    reset.appendChild(icon("redo"));
    reset.setAttribute("aria-label", "既定に戻す");
    reset.dataset.tip = `既定（${fmtParam(d.default, d)}）に戻す`;
    reset.toggleAttribute("aria-disabled", !set);
    reset.onclick = async () => { if (!set) return; await api("PATCH", personApi(p.name), { params: { [d.key]: null } }); reloadPerson(); };
    r.append(f, reset);
    pb.appendChild(r);
  }
  // the lines it speaks
  const sets = $("p-sets");
  sets.textContent = "";
  const cur = setOf(p.sample) || TRIAL_SETS[0];
  for (const s of TRIAL_SETS) {
    const b = el("button", s === cur ? "on" : "", s[0]);
    b.onclick = async () => { await api("PATCH", personApi(p.name), { sample: s[1][0][1] }); reloadPerson(); };
    sets.appendChild(b);
  }
  // Three under its name; what more the set has goes with its own lines.
  const given = cur[1].map(([dir, text]) => ({ dir, text })), says = given.slice(0, 3);
  if (lineAt >= says.length) lineAt = 0;
  paintSays(p, says);
  paintCandidates(p, says, h);
  paintTrials(p, given.slice(3));
  // where the persona is used
  $("p-used-n").textContent = `${p.used.length}本`;
  const u = $("p-used");
  u.textContent = "";
  for (const x of p.used) {
    const a = el("div", "u");
    const dir = dirOf(x.path);
    if (dir) a.appendChild(el("span", "", `${dir}/`));
    a.appendChild(el("b", "", stemOf(x.path)));
    a.appendChild(el("span", "", `${x.lines}行`));
    a.onclick = () => (x.path === currentRel ? (location.hash = "#/") : openScript(x.path));
    u.appendChild(a);
  }
  if (!p.used.length) u.appendChild(el("div", "note", "まだどの台本でも使われていません"));
  refreshHoverSymbols();
}
// Trial lines: the set's, then the persona's own. Each has its takes, heard and compared as a
// script's are; a line not made yet is made when one of its places is pressed, and its first take
// by itself once the persona is changed here (not when it is only opened), if takes are made
// by themselves. Built again only
// when what decides them changes, so a take being made or a line being typed is left alone.
// A voice as the loudness of its words, drawn in what is heard of it so far.
function paintWave(box, url, look = url) {
  const w = el("span", "wave");
  for (let i = 0; i < 16; i++) w.append(el("i"));
  box.append(w);
  voiceShape(look).then(s => { if (s) [...w.children].forEach((b, i) => { b.style.height = `${Math.max(10, 100 * Math.max(...s.slice(i * 4, i * 4 + 4)))}%`; }); });
  box.addEventListener("mouseenter", function go() {
    const step = () => {
      const on = current && current.url === url && !audio.paused;
      const at = on && audio.duration ? audio.currentTime / audio.duration : 0;
      [...w.children].forEach((b, i) => b.classList.toggle("past", on && i / 16 <= at));
      if (box.isConnected && (on || box.matches(":hover"))) requestAnimationFrame(step);
    };
    step();
  });
}
// The same words drawn again are a shuffle; words written anew make voices, and the button says so
// as they are written.
function paintMake() {
  const p = person;
  const again = p.candidates.length > 0 && !p.error && (p.drawn_from === null || p.drawn_from.trim() === $("p-caption").value.trim())
    && (p.drawn_model ?? p.model) === p.cast_model;
  $("p-make").innerHTML = again ? `${svg("shuffle")}シャッフル` : `${svg("sparkles")}声を作る`;
  // One black button at a time: with a voice on, the next step is to keep it.
  $("p-make").classList.toggle("again", again || !!wornBy(p));
  $("p-own-swap").classList.toggle("again", p.candidates.some(c => c.seed !== p.chosen));
  $("p-make").disabled = $("p-caption").disabled || p.generating > 0 || p.candidates.filter(c => c.held).length === 4;
}
// The persona's face, in the voice under the hand, else the one it has on, else its own.
function paintFace() {
  const p = person, hot = $("p-cands").querySelector(".cand:hover");
  const c = hot ? p.candidates.find(x => x.seed === +hot.dataset.seed) : casting(p) && wornBy(p);
  paintPortrait($("p-avatar").querySelector(".pic"), p.name, p.image_url, c ? c.url : p.voice_url, true);
}
// A line in a voice: the persona's own (`seed` null) or a candidate's. Resting on it plays it; one
// not read yet is read when pressed. `words`: the line itself stands in it; without them, the look
// of the voice (`url`), the same whatever it reads.
function sayCell(p, v, ln, words, press) {
  const c = el("div", "cand say");
  const button = (cls, does) => {
    const b = el("button", cls);
    b.setAttribute("aria-label", `${v.label}、${ln.dir || ln.text}`);
    b.onclick = () => { press(); if (does) does(); };
    if (words) {
      const t = el("span", "tt");
      if (ln.dir) t.append(el("span", "tdir", ln.dir));
      t.append(el("span", "tsay", ln.text));
      b.append(t);
    }
    c.replaceChildren(b, ...[...c.children].filter(x => x.classList.contains("hold")));
    return b;
  };
  const name = b => { if (!words && v.file) { b.title = v.file; b.append(el("span", "say-file", v.file)); } };
  c.ready = url => {
    c.done = true;
    const b = button("hear", () => playToEnd(url, b));
    b.dataset.url = url;
    paintWave(b, url, v.url);
    hearOnHover(b, url);
    name(b);
    return b;
  };
  const ask = () => { const b = button("ask", () => c.make(true)); b.insertAdjacentHTML("beforeend", svg("play")); if (!words) paintWave(b, "", v.url); name(b); };
  // False when it failed or is not on the page any more.
  c.make = async hand => {
    if (c.done || c.busy) return true;
    c.busy = true;
    button("ask busy", null).append(el("span", "", "生成中…"));
    const r = await send("POST", personApi(p.name, "try"), { seed: v.seed, direction: ln.dir, text: ln.text });
    c.busy = false;
    if (!c.isConnected) return false;
    if (!r.ok) {
      const b = button("ask failed", () => c.make(true));
      b.append(el("span", "", "生成できませんでした"));
      b.title = await r.text();
      return false;
    }
    const url = (await r.json()).url, b = c.ready(url);
    // Pressed to be heard, and the hand is still there.
    if (hand && c.matches(":hover")) playToEnd(url, b);
    return true;
  };
  ask();
  return c;
}
// Those read before are there at once; the first `auto` of the others are read by themselves.
function fillCells(p, v, says, cells, auto) {
  send("POST", personApi(p.name, "trials"), { seed: v.seed, lines: says.map(l => [l.dir, l.text]) }).then(async r => {
    const have = r.ok ? (await r.json()).have : [];
    cells.forEach((c, i) => { if (!c.done && !c.busy && have[i] && have[i][0]) c.ready(have[i][0]); });
    for (const c of cells.slice(0, auto)) if (!c.isConnected || !await c.make(false)) return;
  });
}
const saysKey = (p, says, v) => [p.name, v.model, p.params, says];
// The lines the persona speaks, in the voice it has on, else its own. The one pressed last is the
// one the candidates speak.
function paintSays(p, says) {
  const box = $("p-lines"), c = casting(p) ? wornBy(p) : null;
  const key = JSON.stringify([c ? c.seed : p.voice_url, ...saysKey(p, says, c || p)]);
  if (box.dataset.key !== key) {
    // Its own voice changed here, and not only opened: read anew by itself, if takes are made so.
    const auto = !c && box.dataset.who === p.name && box.dataset.voice !== String(p.voice_url) && state.auto ? says.length : 0;
    box.dataset.key = key;
    box.dataset.who = p.name;
    if (!c) box.dataset.voice = p.voice_url;
    const v = c || { seed: null, label: p.name };
    const cells = says.map((ln, i) => sayCell(p, { seed: v.seed, label: p.name }, ln, true, () => { lineAt = i; paintPerson(false); }));
    box.replaceChildren(...cells);
    const mute = !c && !p.voice_url;
    box.classList.toggle("mute", mute);
    if (mute) for (const b of box.querySelectorAll(".ask")) b.onclick = () => { lineAt = cells.indexOf(b.parentNode); paintPerson(false); };
    else fillCells(p, v, says, cells, auto);
  }
  [...box.children].forEach((x, i) => x.classList.toggle("on", casting(p) && i === lineAt));
}
// Four voices to choose from, each in its place, speaking the line chosen. Pressed, one is put on the
// persona; the pin keeps one when the others are shuffled. The one made the persona's goes up to it,
// and its voice so far comes down where that was.
function paintCandidates(p, says, h) {
  const box = $("p-cands"), ln = [says[lineAt]];
  const wait = h && h.preparing ? "準備中" : "生成中…";
  while (box.children.length < 4) box.append(el("div", "slot"));
  const none = !p.making.length && !p.candidates.some(c => c.seed !== p.chosen);
  box.classList.toggle("none", none);
  // Told apart only when voices of more than one model stand side by side.
  const mixed = new Set(p.candidates.filter(c => c.seed !== p.chosen).map(c => c.model)).size > 1;
  box.dataset.say = none ? `ここに、${p.name}の声の候補が並びます` : "";
  for (let k = 0; k < 4; k++) {
    const making = p.making.includes(k);
    // Personas made before had the voice in use among the four as well.
    const c = making ? null : p.candidates.find(x => x.seed % 10 === k && x.seed !== p.chosen);
    const slot = box.children[k];
    const key = JSON.stringify(c ? [c.seed, ...saysKey(p, ln, c)] : making && wait);
    if (slot.dataset.key !== key) {
      // Just made from words: it speaks the line to be heard by.
      const fresh = c && !c.file && slot.dataset.who === p.name && slot.dataset.key === JSON.stringify(wait) ? 1 : 0;
      slot.dataset.who = p.name;
      slot.dataset.key = key;
      slot.replaceChildren();
      if (making) slot.append(el("div", "cand wait", wait));
      if (c) {
        const v = { ...c, label: `候補${k + 1}` };
        const cell = sayCell(p, v, ln[0], false, () => { worn = c.seed; paintPerson(false); }), hold = el("button", "hold");
        cell.dataset.seed = c.seed;
        cell.onmouseenter = cell.onmouseleave = paintFace;
        hold.innerHTML = svg("pin");
        hold.dataset.tip = "保留";
        hold.setAttribute("aria-label", "保留");
        hold.onclick = async () => { await api("POST", personApi(p.name, "hold"), { seed: c.seed, on: hold.getAttribute("aria-pressed") !== "true" }); reloadPerson(); };
        cell.append(hold);
        slot.append(cell);
        fillCells(p, v, ln, [cell], fresh);
      }
    }
    const cell = slot.querySelector(".say"), hold = slot.querySelector(".hold");
    if (!cell) continue;
    cell.classList.toggle("on", c.seed === worn);
    if (mixed) cell.dataset.model = c.model; else delete cell.dataset.model;
    cell.firstChild.setAttribute("aria-pressed", c.seed === worn);
    hold.classList.toggle("on", c.held);
    hold.setAttribute("aria-pressed", c.held);
  }
}
// The voice goes over to the persona, so it is seen whose it became.
async function flyVoice() {
  const w = $("p-cands").querySelector(".say.on .wave");
  if (!w || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const a = w.getBoundingClientRect(), z = $("p-avatar").getBoundingClientRect();
  await w.animate([{ transform: "none" }, { transform: `translate(${z.left + z.width / 2 - a.left - a.width / 2}px, ${z.top + z.height / 2 - a.top - a.height / 2}px) scale(.5)`, opacity: .2 }], { duration: 200, easing: "ease-in" }).finished.catch(() => {});
}
$("p-take").onclick = async () => {
  const p = person, c = p && wornBy(p);
  if (!c) return;
  $("p-take").disabled = true;
  if (!await api("POST", personApi(p.name, "fix"), { seed: c.seed })) { $("p-take").disabled = false; return; }
  await flyVoice();
  if (!person || person.name !== p.name) return;
  changing = false;
  worn = null;
  if (fromScript) { location.hash = "#/"; showChanged(p.name); }
  else reloadPerson();
};
$("p-close").onclick = () => {
  worn = null;
  if (fromScript) { location.hash = "#/"; return; }
  changing = false;
  openWords(false);
  paintPerson(false);
};

function paintTrials(p, given) {
  const tr = $("p-trial");
  const lines = [...given, ...(p.free || []).map(text => ({ dir: "", text, own: true }))];
  const key = JSON.stringify([p.name, p.voice_url, p.model, p.params, lines, state && state.takes_per_line]);
  if (tr.dataset.key === key) return;
  if (tr.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
  const changed = tr.dataset.who === p.name;
  tr.dataset.key = key;
  tr.dataset.who = p.name;
  tr.textContent = "";
  const rowsOf = [];
  for (const [i, ln] of lines.entries()) {
    const r = el("div", ln.own ? "trow own" : "trow");
    const t = el("div", "tt");
    if (ln.own) {
      const inp = el("input");
      inp.value = ln.text;
      inp.placeholder = "セリフを入力";
      inp.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) inp.blur(); };
      inp.onchange = () => saveOwn(p, i - given.length, inp.value);
      t.appendChild(inp);
      const x = el("button", "x");
      x.innerHTML = svg("x");
      x.setAttribute("aria-label", "この行を削除");
      x.onclick = () => saveOwn(p, i - given.length, "");
      r.appendChild(x);
    } else {
      if (ln.dir) t.appendChild(el("div", "tdir", ln.dir));
      t.appendChild(el("div", "tsay", ln.text));
    }
    const box = el("span", "takes");
    r.append(t, box);
    tr.appendChild(r);
    rowsOf.push({ ln, box });
  }
  const add = el("button", "trial-add");
  add.innerHTML = `${svg("plus")}<span>行を追加</span>`;
  add.onclick = async () => {
    const free = [...(p.free || []), ""];
    // An empty line is shown at once to be typed in; it is kept once it has words.
    p.free = free;
    tr.dataset.key = tr.dataset.who = "";
    paintTrials(p, given);
    const ins = tr.querySelectorAll(".trow.own input");
    if (ins.length) ins[ins.length - 1].focus();
  };
  tr.appendChild(add);
  const n = (state && state.takes_per_line) || 4;
  const paintCells = have => rowsOf.forEach(({ ln, box }, i) => {
    box.textContent = "";
    for (let k = 0; k < n; k++) {
      const url = have && have[i] && have[i][k];
      if (url) {
        const c = takeCell(String(k + 1), url, "");
        c.onclick = () => playToEnd(url, c);
        box.appendChild(c);
      } else {
        const c = el("span", "cell pending", String(k + 1));
        if (p.voice_url && ln.text.trim()) {
          c.classList.add("ask");
          c.onclick = () => makeTrial(p, ln, box, n);
        }
        box.appendChild(c);
      }
    }
  });
  paintCells(null);
  const ask = lines.map(l => [l.dir, l.text]).filter(([, t]) => t.trim());
  if (!p.voice_url || !ask.length) return;
  send("POST", personApi(p.name, "trials"), { lines: lines.map(l => [l.dir, l.text.trim() || "　"]) })
    .then(r => (r.ok ? r.json() : null))
    .then(async x => {
      if (!x || tr.dataset.key !== key) return;
      paintCells(x.have);
      if (!changed || !state.auto) return;
      for (const { ln, box } of rowsOf) if (ln.text.trim() && !await makeTrial(p, ln, box, 1)) return;
    });
}
// A trial line's first n takes made one after another, each heard as soon as it is there. False
// when one failed, or the lines were drawn anew meanwhile.
async function makeTrial(p, ln, box, n) {
  // Asked for more while the first is being made: it goes on to those.
  if (box.dataset.busy) { box.dataset.busy = Math.max(n, box.dataset.busy); return true; }
  box.dataset.busy = n;
  const cells = [...box.children];
  for (let k = 0; k < +box.dataset.busy; k++) {
    const old = cells[k];
    if (old.classList.contains("ready")) continue;
    old.className = "cell busy";
    old.textContent = "…";
    old.onclick = null;
    const r = await send("POST", personApi(p.name, "try"), { direction: ln.dir, text: ln.text, take: k });
    if (!box.isConnected) return false;
    if (!r.ok) {
      old.className = "cell failed ask";
      old.textContent = "!";
      old.title = await r.text();
      old.onclick = () => { delete box.dataset.busy; makeTrial(p, ln, box, n); };
      return false;
    }
    const url = (await r.json()).url;
    const c = takeCell(String(k + 1), url, "");
    c.onclick = () => playToEnd(url, c);
    old.replaceWith(c);
    cells[k] = c;
  }
  delete box.dataset.busy;
  return true;
}
// The persona's own trial lines are kept in its file; an emptied line goes.
async function saveOwn(p, i, text) {
  const free = [...(p.free || [])];
  free[i] = text.trim();
  p.free = free.filter(Boolean);
  await api("PATCH", personApi(p.name), { free: p.free });
  $("p-trial").dataset.key = "";
  reloadPerson();
}
const fmtParam = (v, d) => (d.step >= 1 ? String(Math.round(v)) : Number(v).toFixed(2));
// The models as a menu under the button, the one in use ticked.
$("p-model").onclick = () => {
  const b = $("p-model");
  if (!person || floating()) { hidePop(); return; }
  const r = b.getBoundingClientRect();
  showMenu(r, menu => {
    menu.style.minWidth = `${r.width}px`;
    const head = new Map((b.groups || []).map(([name, ms]) => [ms[0], name]));
    for (const [m, label] of b.models || []) {
      if (head.has(m)) menu.appendChild(el("div", "mh", head.get(m)));
      opt(menu, label, async () => {
        hidePop();
        if (m === b.dataset.chosen) return;
        await api("PATCH", personApi(person.name), { model: m });
        reloadPerson();
      }, { tick: m === b.dataset.chosen });
    }
  });
};
// The picture and colour: the shipped pictures, then the ones added and +, then colours.
// The one worn, pressed again, is taken off.
$("p-avatar").onclick = () => {
  if (!$("pop").hidden && $("pop").classList.contains("faces")) { hidePop(); return; }
  showPop($("p-avatar"), pop => { pop.classList.add("faces"); paintFaces(); });
};
async function paintFaces() {
  const pop = $("pop");
  if (pop.hidden || !pop.classList.contains("faces") || !person) return;
  const name = person.name;
  const images = await getJson("/api/images");
  if (pop.hidden || !person || person.name !== name) return;
  const cur = person.image || null;
  const [bg] = colorOf(name);
  const set = async body => {
    if (await api("PATCH", personApi(name), body)) { await refresh(false); await reloadPerson(); paintFaces(); }
  };
  const cell = (on, fill, onclick) => {
    const b = el("button", "face" + (on ? " on" : ""));
    b.style.background = bg;
    fill(b);
    b.onclick = onclick;
    return b;
  };
  const shipped = el("div", "faces-grid"), mine = el("div", "faces-grid");
  for (const im of images) {
    const b = cell(cur === im.id, b => { const i = el("img"); i.src = im.url; i.alt = ""; b.appendChild(i); }, () => set({ image: cur === im.id ? "" : im.id }));
    if (!im.builtin) {
      const x = el("span", "x", "✕");
      x.setAttribute("aria-label", "この画像を削除");
      x.onclick = async ev => {
        ev.stopPropagation();
        if (await api("DELETE", `/api/images/${encodeURIComponent(im.id.slice("images/".length))}`)) { await refresh(false); await reloadPerson(); paintFaces(); }
      };
      b.appendChild(x);
    }
    (im.builtin ? shipped : mine).appendChild(b);
  }
  const add = el("button", "face add");
  add.innerHTML = svg("plus");
  add.setAttribute("aria-label", "画像を追加");
  add.onclick = () => $("p-image").click();
  mine.appendChild(add);
  const colors = el("div", "faces-colors");
  const k = colorIndex(name);
  COLORS.forEach((c, i) => {
    const [cb, cf] = forTheme(c);
    const b = el("button", "sw" + (i === k ? " on" : ""));
    b.style.background = cb;
    b.style.color = cf;
    b.onclick = () => set({ color: i });
    colors.appendChild(b);
  });
  pop.textContent = "";
  pop.append(shipped, mine, colors);
  // Clear of the round portrait, not touching it.
  const r = $("p-avatar").getBoundingClientRect();
  place(pop, { left: r.left, top: r.top, bottom: r.bottom + 10 });
}
$("pop").addEventListener("dragover", e => { if ($("pop").classList.contains("faces")) e.preventDefault(); });
$("pop").addEventListener("drop", e => {
  if (!$("pop").classList.contains("faces")) return;
  e.preventDefault();
  const f = [...e.dataTransfer.files].find(f => f.type.startsWith("image/"));
  if (f) addFace(f);
});
async function addFace(f) {
  if (!person) return;
  const r = await fetch(personApi(person.name, "image"), { method: "POST", headers: { "Content-Type": f.type }, body: f });
  if (!r.ok) flash(await r.text());
  await refresh(false);
  await reloadPerson();
  paintFaces();
}
$("p-image").onchange = () => {
  const f = $("p-image").files[0];
  $("p-image").value = "";
  if (f) addFace(f);
};
$("p-dup").onclick = () => person && duplicatePerson(person.name);
async function reloadPerson() {
  if (!personName) return;
  const name = personName;
  const res = await fetch(personApi(name));
  if (res.ok && name === personName) { person = await res.json(); paintPerson(false); }
}
let personSaving = Promise.resolve();
async function savePersonFields() {
  if (!person) return;
  const voice_caption = $("p-caption").value;
  if (voice_caption === person.voice_caption) return personSaving;
  person.voice_caption = voice_caption;
  const name = person.name;
  personSaving = personSaving.then(() => api("PATCH", personApi(name), { voice_caption }));
  return personSaving;
}
$("p-caption").addEventListener("blur", savePersonFields);
// Rename where the name is shown: Enter or leaving the name.
async function renamePerson() {
  if (!person) return;
  const old = person.name;
  const name = $("p-name").textContent.trim();
  if (!name || name === old) { $("p-name").textContent = old; return; }
  const res = await send("POST", personApi(old, "rename"), { name });
  if (!res.ok) { flash(await res.text()); $("p-name").textContent = old; return; }
  const r = await res.json();
  flash(`「${old}」を「${name}」に変更しました（台本${r.scripts}本の${r.lines}行も変更）`);
  location.hash = personPage(name);
}
$("p-name").addEventListener("keydown", e => { if (!e.isComposing && e.key === "Enter") { e.preventDefault(); $("p-name").blur(); } if (e.key === "Escape") { $("p-name").textContent = person.name; $("p-name").blur(); } });
$("p-name").addEventListener("blur", renamePerson);
$("p-delete").onclick = async () => {
  if (!person) return;
  if (!confirm(`「${person.name}」を削除しますか？\n声のファイルは保管され、台本の行もそのまま残ります。`)) return;
  if (await api("DELETE", personApi(person.name))) location.hash = "#/people";
};
const CAPTION_SEP = /([、。,，\s]+)/;
// A word put in the voice description, or taken out if it is there.
function toggleCaptionWord(w) {
  const t = $("p-caption");
  const parts = t.value.trim().split(CAPTION_SEP);
  const k = parts.indexOf(w);
  if (k >= 0) {
    if (k + 1 < parts.length) parts.splice(k, 2);
    else if (k > 0) parts.splice(k - 1, 2);
    else parts.splice(k, 1);
    t.value = parts.join("");
  } else {
    const v = t.value.trim();
    t.value = v ? `${v.replace(/[、。]$/, "")}、${w}` : w;
  }
  paintMake();
  savePersonFields();
}
// Words for a voice description, in the order Irodori's guide (docs/inference.md, "Voice caption")
// says a description names them: who, pitch, resonance, texture. How it is spoken (feelings,
// pace) is not the voice's, and is left out, as the guide asks.
const VOICE_PALETTE = {
  groups: [["who", "誰"], ["pitch", "高さ"], ["resonance", "響き"], ["texture", "質感"]],
  items: [
    ["who", ["女性", "男性", "少女", "少年", "若い女性", "若い男性", "大人の女性", "大人の男性", "中年の女性", "中年の男性", "年配の女性", "年配の男性", "中性的"]],
    ["pitch", ["高い声", "やや高い声", "中くらいの高さ", "やや低い声", "低い声", "深く低い声"]],
    ["resonance", ["明るい響き", "軽い響き", "空気を含んだ", "細い", "温かみのある", "豊かな響き", "暗い響き", "鼻にかかった", "胸に響く", "頭に響く"]],
    ["texture", ["澄んだ", "滑らか", "柔らかい", "息まじり", "ハスキー", "かすれた", "ざらついた", "少し張りつめた"]],
  ].flatMap(([group, ws]) => ws.map(label => ({ label, group, tag: label }))),
};
// The same picker as the acting window, laid in the page under the description: a field, a tab
// for each kind, the words. A word pressed goes into the description (or out, if it is in); the
// words in it are shown so.
function markVoiceWords() {
  const words = new Set($("p-caption").value.split(CAPTION_SEP));
  for (const b of $("p-words").querySelectorAll(".pk-item")) {
    const l = b.querySelector(".pk-label");
    if (l) b.classList.toggle("cur", words.has(l.textContent));
  }
}
candidatePicker($("p-words"), "voice", "声の言葉", c => { if (person && !$("p-caption").disabled) { toggleCaptionWord(c.label); markVoiceWords(); } }, null, null,
  { inline: true, onFree: q => { if (person) { toggleCaptionWord(q); markVoiceWords(); } }, onCancel: () => document.activeElement.blur() }).then(markVoiceWords);
$("p-caption").addEventListener("input", () => { markVoiceWords(); makeError = ""; if (person) paintPerson(false); });
for (const b of $("p-how").children) b.onclick = () => {
  if (!person || b.hasAttribute("aria-disabled")) return;
  personHow.set(person.name, b.dataset.how);
  paintPerson(false);
};
$("p-change").onclick = () => {
  if (!person) return;
  changing = true;
  makeError = "";
  openWords(false);
  paintPerson(false);
};
function openWords(on) {
  const w = $("p-words");
  w.hidden = !on;
  $("p-words-open").classList.toggle("open", on);
  $("p-words-open").setAttribute("aria-expanded", on);
  if (on) { markVoiceWords(); const pb = w.querySelector(".pk-body"); if (pb) pb.dispatchEvent(new Event("scroll")); }
}
$("p-words-open").onclick = () => openWords($("p-words").hidden);
// It lies over what is under the box, so nothing moves; a press elsewhere puts it away.
document.addEventListener("mousedown", e => { if (!$("p-words").hidden && !e.target.closest("#p-words, #p-caption, #p-words-open")) openWords(false); });
// A recording brought in: whatever the browser can play (wav, mp3, m4a, a video's sound…) is
// turned into a plain wav here, one channel, at most the 120 seconds Irodori takes.
const OWN_MAX_SECONDS = 120;
function wavFrom(buf) {
  const rate = buf.sampleRate;
  const n = Math.min(buf.length, Math.round(OWN_MAX_SECONDS * rate));
  const mono = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += d[i] / buf.numberOfChannels;
  }
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, t) => { for (let i = 0; i < t.length; i++) out.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); out.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  str(36, "data"); out.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, mono[i])) * 0x7fff, true);
  return { blob: new Blob([out.buffer], { type: "audio/wav" }), cut: buf.length > n };
}
async function bringVoice(file) {
  if (!person || !file) return;
  const name = person.name;
  const drop = $("p-by-audio");
  makeError = "";
  drop.classList.add("busy");
  try {
    let buf;
    const ctx = new AudioContext();
    try { buf = await ctx.decodeAudioData(await file.arrayBuffer()); } finally { ctx.close(); }
    const { blob, cut } = wavFrom(buf);
    const r = await fetch(personApi(name, "voice"), { method: "POST", headers: { "Content-Type": "audio/wav", "X-File-Name": encodeURIComponent(file.name) }, body: blob });
    if (!r.ok) throw new Error(await r.text());
    if (cut) flash(`最初の${OWN_MAX_SECONDS}秒だけを使用します`);
    reloadPerson();
  } catch (e) {
    makeError = e instanceof DOMException || e.name === "EncodingError" ? "この音声ファイルは読み込めません" : String(e.message || e);
    if (person && person.name === name) paintPerson(false);
  } finally {
    drop.classList.remove("busy");
  }
}
$("p-audio-file").onchange = e => { const f = e.target.files[0]; e.target.value = ""; bringVoice(f); };
$("p-by-audio").addEventListener("dragover", e => { e.preventDefault(); $("p-by-audio").classList.add("over"); });
$("p-by-audio").addEventListener("dragleave", () => $("p-by-audio").classList.remove("over"));
$("p-by-audio").addEventListener("drop", e => { e.preventDefault(); $("p-by-audio").classList.remove("over"); bringVoice(e.dataTransfer.files[0]); });
$("p-own-swap").onclick = () => $("p-audio-file").click();
$("p-make").onclick = async () => {
  await savePersonFields();
  const res = await send("POST", personApi(person.name, "candidates"), {});
  makeError = res.ok ? "" : await res.text();
  reloadPerson();
};
