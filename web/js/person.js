// ---------- portraits: an image if one was put, else dots its voice spreads over ----------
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
// The loudness of a voice as waves: smoothed over what is beside it, its quietest 0 and its loudest 1.
function wavesOf(rms) {
  const v = rms.map((_, k) => {
    let sum = 0, all = 0;
    for (let d = -9; d <= 9; d++) if (rms[k + d] !== undefined) { const w = Math.exp(-d * d / 18); sum += rms[k + d] * w; all += w; }
    return sum / all;
  });
  const low = Math.min(...v), span = Math.max(...v) - low || 1;
  return v.map(x => (x - low) / span);
}
// The first letter of the name speaks from its corner, and its voice goes out over a field of dots, the
// louder the larger: at rest the whole of the voice, from its start by the letter to its end far off.
// No voice: quiet grey dots. In the small list there is room for the letter alone.
function paintPortrait(box, name, image, voice, small) {
  const key = `${name}|${image}|${voice}|${small}|${isDark()}|${colorIndex(name)}`;
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.textContent = "";
  const [bg, fg] = colorOf(name);
  box.style.background = image || small ? bg : "";
  box.style.color = small ? fg : "";
  box.voice = { name, draw: null, shape: null };
  if (image) {
    // The picture stands on the persona's colour.
    const img = el("img");
    img.src = image;
    img.alt = name;
    box.appendChild(img);
    return;
  }
  if (small) { box.appendChild(letterOf(name)); return; }
  const cv = el("canvas"), N = 24, SIZE = 528, X = 13.5, Y = 86.5, step = 86 / (N - 1);
  cv.width = cv.height = SIZE;
  box.appendChild(cv);
  const g = cv.getContext("2d"), ink = voice ? fg : isDark() ? "#888" : "#999";
  g.scale(SIZE / 100, SIZE / 100);
  // `heard` is the loudness now, by how far it has come; `mix` how much of it is shown over the voice at rest.
  const draw = (shape, heard, mix = 0) => {
    g.globalAlpha = 1;
    g.fillStyle = isDark() ? "#202020" : "#f4f4f4";
    g.fillRect(0, 0, 100, 100);
    g.fillStyle = ink;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = 7 + i * step, y = 7 + j * step, far = Math.hypot(Math.max(0, x - X), Math.max(0, Y - y)) / 100;
      if (far < .16) continue;
      let v = 0;
      if (shape) {
        const at = Math.min(1, (far - .12) / 1.1) * (shape.length - 1), k = Math.floor(at);
        v = (shape[k] + ((shape[k + 1] ?? shape[k]) - shape[k]) * (at - k)) ** 1.25;
      }
      if (mix) v += (heard(far) - v) * mix;
      v = Math.min(1, v * (1.05 - far * .45));
      g.globalAlpha = voice ? .13 + .87 * v : .6;
      g.beginPath();
      g.arc(x, y, step * ((voice ? .08 : .13) + .36 * v), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    g.font = "600 15px " + getComputedStyle(document.body).fontFamily;
    const letter = [...name][0] || "?", [dx, dy] = letterPlace(letter);
    g.fillText(letter, X + dx * 15, Y + dy * 15);
  };
  draw(null);
  box.voice.draw = draw;
  if (voice) voiceShape(voice).then(sh => { if (sh && box.dataset.key === key) draw(box.voice.shape = wavesOf(sh)); });
}

// While a persona's voice sounds (its trial lines, candidates, its voice), what is heard goes out over
// its dots; a picture grows a little instead.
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
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let speaking = null;   // { name, url, env, t: the moment heard, mix, last, stopped: when, or 0 }
function paintSpeaking() {
  const now = current && !audio.paused ? personaOfUrl(current.url) : null;
  if (!now) {
    if (speaking && !speaking.stopped) { speaking.stopped = performance.now(); showSpeaking(); ebb(speaking.stopped); }
    return;
  }
  if (!speaking || speaking.name !== now || speaking.url !== current.url) {
    const same = speaking && speaking.name === now;
    if (speaking && !same) { speaking.mix = 0; showSpeaking(0); }
    const me = speaking = { name: now, url: current.url, env: same ? speaking.env : null, mix: same ? speaking.mix : 0, last: performance.now() };
    // Until the next line's is read, it is drawn on with the last one's.
    envelopeOf(me.url).then(e => { if (e) me.env = e; });
  }
  speaking.stopped = 0;
  speaking.t = audio.currentTime;
  showSpeaking(1);
}
// Stopped: what was heard last goes on outward while the whole of the voice comes back.
function ebb(since) {
  if (!speaking || speaking.stopped !== since) return;
  if (!speaking.mix) { speaking = null; return; }
  requestAnimationFrame(() => { if (speaking && speaking.stopped === since) { showSpeaking(-.6); ebb(since); } });
}
// `way`: whether what is heard comes in (above 0), goes out (below), or stays as it is.
function showSpeaking(way = 0) {
  const s = speaking, now = performance.now(), t = s.t + (s.stopped ? (now - s.stopped) / 1000 : 0);
  s.mix = calm.matches ? 0 : Math.max(0, Math.min(1, s.mix + way * (now - s.last) / 300));
  s.last = now;
  // It takes 0.8 s across. Five moments together, or the dots flicker.
  const heard = far => {
    const k = Math.floor((t - far * .8) / .02);
    let v = 0;
    if (s.env) for (let d = -2; d <= 2; d++) if (k + d >= 0 && (k + d) * .02 <= s.t) v += s.env[k + d] || 0;
    return Math.min(1, v / 5 * 1.3);
  };
  for (const b of document.querySelectorAll(".pic")) {
    if (!b.voice || b.voice.name !== s.name) continue;
    if (!b.voice.draw) b.classList.toggle("speaking", !s.stopped && way > 0);
    else if (b.voice.shape) b.voice.draw(b.voice.shape, heard, s.mix);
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
    if (Array.isArray(appSettings.samples) && appSettings.samples.length) TRIAL_SETS = appSettings.samples.map(([name, lines]) => [told(name), lines.map(([d, text]) => [told(d), text])]);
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
    if (!sets.length) sets.push([T`ふつう`, []]);
    sets[sets.length - 1][1].push([dir, l.replace(/^[@＠]\S*\s+/, "")]);
  }
  return sets.filter(s => s[0] && s[1].length);
}
function setOf(sample) {
  return TRIAL_SETS.find(([, lines]) => lines[0][1] === sample) || null;
}

// ---------- the persona list, like a character select ----------
let selectedPerson = null;
const peopleLook = tilesLook($("pl-look"), $("tiles"), "people", [["name", T`名前`], ["changed", T`更新した日`]], () => paintPeople());
function paintPeople() {
  if (!state) return;
  const box = $("tiles");
  $("pl-count").textContent = T`${state.personas.length}人`;
  if (!selectedPerson || !persona(selectedPerson)) selectedPerson = state.personas[0] ? state.personas[0].name : null;
  const all = [...state.personas].sort(peopleLook.sort === "changed" ? (a, b) => (b.changed || 0) - (a.changed || 0) : (a, b) => byName(a.name, b.name));
  redrawn(box, [all, isDark(), peopleLook.look], () => peopleTiles(box, all));
}
function peopleTiles(box, all) {
  const keep = new Map([...box.querySelectorAll(".tile[data-name]")].map(c => [c.dataset.name, c])), out = [];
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
    paintPortrait(t.querySelector(".pic"), p.name, p.image_url, p.voice_url, peopleLook.look === "list");
    t.querySelector(".t-name").textContent = p.name;
    t.onclick = () => { location.hash = personPage(p.name); };
    // Heard without opening: the button on its picture, there while the hand is on it.
    // Kept while the voice is the same, so a drawing again does not take it from under the hand.
    let pb = t.querySelector(".pic > .pb");
    if (pb && pb.dataset.url !== p.voice_url) { pb.remove(); pb = null; }
    if (!pb && p.voice_url) t.querySelector(".pic").appendChild(playButton(p.voice_url, T`声を再生`));
    out.push(t);
  }
  const add = el("button", "tile add");
  add.innerHTML = `<span class="pic">${svg("plus")}</span><span class="t-name">${T`新しいペルソナ`}</span>`;
  add.onclick = () => newPerson();
  return [...out, add];
}
async function duplicatePerson(name) {
  const r = await send("POST", personApi(name, "duplicate"));
  if (!r.ok) { flash(await said(r)); return; }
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
// The candidate the persona has on, to be heard in it before it is made its voice.
let worn = null;
// The adjustments tried while a voice is chosen; the persona's own once they are decided on with it.
let tuned = null;
const paramsOf = p => casting(p) && tuned || p.params || {};
// What is written on the page to be heard, its acting first: the line at -1. Kept with the persona.
const own = { dir: "", text: "", own: true };
let ownCell = null, ownWait = 0;
// Came from a line of the script to have a voice (`asksFor`, said there): once it is had, back to it.
let fromScript = false, asksFor = null;
const wornBy = p => p.candidates.find(c => c.seed === worn && c.seed !== p.chosen) || null;
// Which way a voice is had, by persona.
const personHow = new Map();
async function openPerson(name) {
  personName = name;
  await Promise.all([savePersonFields(), saveOwn()]);
  if (personName !== name) return;
  changing = worn = tuned = null;
  makeError = "";
  fromScript = asksFor === name;
  asksFor = null;
  const res = await fetch(personApi(name));
  if (res.status === 404) {
    const ok = confirm(T`「${name}」というペルソナはありません。作成しますか？`);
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
const INPUT_WHY = info => info ? null : T`音声エンジンに接続していないため、表示できません`;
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
  paintBack();
  // Its colour is where its voice is: what plays it, what is set for it, the voice it has on.
  const [pc, pf] = colorOf(p.name);
  $("view-person").style.setProperty("--pc", pc);
  $("view-person").style.setProperty("--pf", pf);
  // model
  const models = h ? h.models : [];
  const sel = $("p-model");
  const chosen = mine || models[0] || "";
  const opts = models.includes(chosen) || !chosen ? models : [...models, chosen];
  // Known, but its server does not answer; or a model nobody here has.
  const off = new Set((h && h.groups || []).filter(([, , up]) => !up).flatMap(([, ms]) => ms));
  const can = m => models.includes(m) && !off.has(m);
  const missing = T`（使用できません）`;
  sel.dataset.chosen = chosen;
  sel.models = opts.map(m => [m, can(m) ? m : m + missing]);
  // The model chooses the software that makes the voice: grouped by it, and named beside it.
  const has = h && h.groups ? h.groups.filter(([, ms]) => ms.length) : [];
  const groups = has.length > 1 ? has : null;
  sel.groups = groups;
  const by = groups && (groups.find(([, ms]) => ms.includes(chosen)) || [])[0];
  const called = `<span>${esc(opts.length ? (can(chosen) ? chosen : chosen + missing) : T`音声エンジンに未接続`)}</span>${by ? `<span class="by">${esc(by)}</span>` : ""}`;
  inside(sel, called + svg("chev"));
  sel.setAttribute("aria-label", T`声を作るモデル：${chosen}`);
  sel.dataset.tip = T`声を作るモデル`;
  $("p-model-name").textContent = opts.length ? (can(p.model || chosen) ? p.model || chosen : (p.model || chosen) + missing) : T`音声エンジンに未接続`;
  sel.disabled = !opts.length;
  // reference voice
  const why = INPUT_WHY(info);
  // caption
  const capOff = !!(info && !inputs.voice_caption);
  // The persona stays where it is; only what is beside it changes.
  $("p-cast").hidden = !casting(p);
  $("p-used-in").hidden = casting(p);
  // Adjusted where the voice is chosen, once there is one to hear it in.
  $("p-tune").hidden = !casting(p) || !p.voice_url && !p.candidates.length;
  $("p-hear").textContent = casting(p) ? T`候補が話すセリフ` : T`試聴`;
  $("p-change").hidden = casting(p);
  inside($("p-change"), p.voice_url ? svg("wave") + T`声を変える` : svg("sparkles") + T`声を作る`);
  $("p-change").classList.toggle("main", !p.voice_url);
  // One way or the other: the switch changes all that is under it.
  const how = capOff ? "audio" : personHow.get(p.name) || (p.voice_file ? "audio" : "words");
  for (const b of $("p-how").children) {
    const on = b.dataset.how === how;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on);
    b.toggleAttribute("aria-disabled", capOff && !on);
    b.dataset.tip = capOff && !on ? T`このモデルでは、テキストから声を作れません` : "";
  }
  $("p-by-words").inert = how !== "words";
  $("p-by-audio").inert = how !== "audio";
  const act = $(how === "words" ? "p-make" : "p-own-swap");
  if (act.previousElementSibling !== sel) act.before(sel);
  $("p-caption").disabled = capOff;
  if (fillInputs) {
    $("p-caption").value = p.voice_caption;
    [own.dir = "", own.text = ""] = p.free || [];
    paintOwnDir();
    $("p-own-text").value = own.text;
  }
  for (const b of $("p-words").children) b.disabled = capOff;
  paintMake();
  const lines = p.used.reduce((n, x) => n + x.lines, 0);
  paintPrep($("p-prep"), h);
  const refused = told((persona(p.name) || {}).refused);
  $("p-voice-note").textContent = refused ? T`このモデルでは、この声を使えませんでした（${refused}）` : "";
  // One row under the box: why there is no voice, else what the voices below are.
  const wrong = makeError || (h && h.preparing ? "" : told(p.error) || why || "");
  $("p-error").textContent = $("p-error").title = wrong || (capOff ? T`このモデルでは、テキストから声を作れません` : "");
  // The step after choosing says whose voice it becomes, and how far that reaches.
  const on = wornBy(p);
  inside($("p-take"), svg("check") + T`${esc(p.name)}の声にする`);
  const set = !!on || !!tuned;
  $("p-take").disabled = !set;
  $("p-take").classList.toggle("main", set);
  $("p-reach").textContent = !set ? "" : [on && on.model !== p.model && T`モデルも ${on.model} になります`, lines && T`台本の${lines}行が、この声になります`].filter(Boolean).join(T`　`);
  const speaks = modelInfo(h, on ? on.model : p.voice_url ? p.model : mine);
  if (casting(p)) paintParams(p, speaks && speaks.params ? speaks.params : [], INPUT_WHY(speaks) || T`このモデルに調整できる項目はありません`);
  // the lines it speaks
  const cur = setOf(p.sample) || TRIAL_SETS[0];
  redrawn($("p-sets"), [p.name, cur[0]], () => TRIAL_SETS.map(s => {
    const b = el("button", s === cur ? "on" : "", s[0]);
    b.onclick = async () => { await api("PATCH", personApi(p.name), { sample: s[1][0][1] }); reloadPerson(); };
    return b;
  }));
  const given = cur[1].map(([dir, text]) => ({ dir, text }));
  paintSays(p, given);
  // One line does not tell a voice: each candidate speaks all that stands there, one after another.
  paintCandidates(p, own.text.trim() ? [{ dir: own.dir, text: own.text }, ...given] : given, h);
  // where the persona is used
  redrawn($("p-used"), p.used, () => p.used.length ? p.used.map(x => {
    const a = el("button", "u");
    const dir = dirOf(x.path);
    a.innerHTML = svg("file");
    if (dir) a.appendChild(el("span", "", `${dir}/`));
    a.append(el("b", "", stemOf(x.path)), el("span", "", T`${x.lines}行`));
    a.onclick = () => (x.path === currentRel ? (location.hash = "#/") : openScript(x.path));
    return a;
  }) : [el("div", "note", T`まだどの台本でも使われていません`)]);
  refreshHoverSymbols();
}
// The one way back, named by where it goes: from choosing a voice to the persona, else to the page it
// was opened from.
const stepIn = () => changing === true && !fromScript;
function paintBack() {
  const from = cameFrom.startsWith("#/people") ? T`ペルソナ` : cameFrom === "#/home" ? T`ホーム`
    : cameFrom.startsWith("#/folder/") ? baseOf(decodeURIComponent(cameFrom.slice(9))) || T`台本` : currentRel ? stemOf(currentRel) : T`台本`;
  $("p-back").href = cameFrom;
  $("p-back-to").textContent = stepIn() ? person.name : from;
}
$("p-back").onclick = e => {
  if (!stepIn()) return;
  e.preventDefault();
  worn = tuned = null;
  changing = false;
  paintPerson(false);
};
// The numbers the model takes, each with where it stands between its least and its most.
function paintParams(p, params, none) {
  const box = $("p-params"), key = JSON.stringify([p.name, params, none]);
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.replaceChildren(...params.map(d => paramRow(p.name, d)));
    if (!params.length) box.appendChild(el("div", "note", none));
  }
  for (const r of box.children) if (r.show && !r.querySelector(".dragging, .editing, :active")) r.show(paramsOf(p));
}
function paramRow(name, d) {
  const r = el("div", "param"), s = el("input", "range");
  const dec = d.step < 1 ? String(d.step).split(".")[1].length : 0;
  const put = async x => {
    if (x === d.default) x = null;   // the same as never set: the voices made so are found again
    if (!person || person.name !== name) return;
    const now = { ...paramsOf(person) }, was = person.params || {};
    if (x === null) delete now[d.key]; else now[d.key] = x;
    // With a voice there, its lines are left alone until it is decided on.
    if (person.voice_url) {
      tuned = Object.keys({ ...now, ...was }).some(k => now[k] !== was[k]) ? now : null;
      paintPerson(false);
      return;
    }
    person.params = now;
    await personInTurn(() => api("PATCH", personApi(name), { params: { [d.key]: x } }));
    reloadPerson();
  };
  const at = x => { s.value = x; s.style.setProperty("--at", `${100 * (x - d.min) / (d.max - d.min)}%`); };
  // The same field as the timeline's level, for a number typed.
  const f = numField({ k: d.key, value: d.default, min: d.min, max: d.max, step: d.step, dec, unit: "" }, at, put);
  Object.assign(s, { type: "range", min: d.min, max: d.max, step: d.step });
  s.setAttribute("aria-label", told(d.label));
  s.oninput = () => { at(+s.value); f._show(+s.value); };
  s.onchange = () => put(+s.value);
  const reset = el("button", "tb sm");
  reset.appendChild(icon("undo"));
  reset.setAttribute("aria-label", T`既定に戻す`);
  reset.dataset.tip = T`既定（${fmtParam(d.default, d)}）に戻す`;
  reset.onclick = () => { if (!reset.hasAttribute("aria-disabled")) put(null); };
  r.append(el("span", "", told(d.label)), f, reset, s);
  r.show = have => {
    const set = have[d.key] !== undefined, x = set ? have[d.key] : d.default;
    f._show(x);
    at(x);
    reset.toggleAttribute("aria-disabled", !set);
  };
  return r;
}
// At its very end what sounds is paused for a moment, before the next line or nothing.
const sounds = () => !audio.paused || audio.ended;
// A voice as the loudness of its words, drawn in what is heard of it so far: of n lines, if it speaks more.
function paintWave(box, url, look = url, n = 1) {
  const w = el("span", "wave");
  for (let i = 0; i < 16; i++) w.append(el("i"));
  box.append(w);
  voiceShape(look).then(s => { if (s) [...w.children].forEach((b, i) => { b.style.height = `${Math.max(10, 100 * Math.max(...s.slice(i * 4, i * 4 + 4)))}%`; }); });
  let going = false;
  const step = () => { if (!going) walk(); };
  const walk = () => {
    const on = current && (n > 1 ? current.el === box : current.url === url) && sounds();
    const at = on ? ((n > 1 && current.say || 0) + (audio.duration ? audio.currentTime / audio.duration : 0)) / n : 0;
    [...w.children].forEach((b, i) => b.classList.toggle("past", on && i / 16 <= at));
    going = box.isConnected && (on || box.matches(":hover"));
    if (going) requestAnimationFrame(walk);
  };
  box.addEventListener("mouseenter", step);
  box.step = step;
}
// The same words drawn again are a shuffle; words written anew make voices, and the button says so
// as they are written.
function paintMake() {
  const p = person;
  const again = p.candidates.length > 0 && !p.error && (p.drawn_from === null || p.drawn_from.trim() === $("p-caption").value.trim())
    && (p.drawn_model ?? p.model) === p.cast_model;
  inside($("p-make"), again ? svg("shuffle") + T`シャッフル` : svg("sparkles") + T`声を作る`);
  // One black button at a time: with a voice on, the next step is to keep it.
  $("p-make").classList.toggle("main", !again && !wornBy(p) && !tuned);
  $("p-own-swap").classList.toggle("main", !p.candidates.some(c => c.seed !== p.chosen) && !tuned);
  $("p-make").disabled = $("p-caption").disabled || p.generating > 0 || p.candidates.filter(c => c.held).length === 4;
}
// The persona's face, in the voice under the hand, else the one it has on, else its own.
function paintFace() {
  const p = person, hot = $("p-cands").querySelector(".cand:hover");
  const c = hot ? p.candidates.find(x => x.seed === +hot.dataset.seed) : casting(p) && wornBy(p);
  paintPortrait($("p-avatar").querySelector(".pic"), p.name, p.image_url, c ? c.url : p.voice_url);
}
// A line in a voice: the persona's own (`seed` null) or a candidate's. Resting on it plays it; one
// not read yet is read when pressed. `words`: the line itself stands in it; without them, the look
// of the voice (`url`), the same whatever it reads. The mark at its left has the persona's colour
// once there is something to hear.
function sayCell(p, v, ln, words, press, after = []) {
  const c = el("div", "cand say"), all = [ln, ...after];
  c.turn = 0;
  const trial = l => request("POST", personApi(p.name, "try"), { seed: v.seed, params: v.params, direction: l.dir, text: l.text });
  // The lines after the first go on by themselves, as far as they are made; one still being made is
  // waited for, unless something else has sounded since.
  let urls = [], waits = null, filling = false;
  const go = (k, kept) => {
    const b = c.firstChild;
    b.dataset.url = urls[k];
    if (!after.length) playToEnd(urls[k], b);
    else {
      if (scene) stopAll();
      playUrl(urls[k], b);
      Object.assign(current, { kept, say: k, then: kept => next(k + 1, kept, audio.src) });
    }
    b.step();
  };
  const next = (k, kept, heard) => {
    waits = null;
    if (k === all.length) return;
    const had = stops;
    if (!urls[k]) waits = () => { if (stops === had) next(k, kept, heard); };
    else if (!current && !scene && audio.src === heard && c.offsetParent && (kept || c.matches(":hover"))) go(k, kept);
  };
  const fill = async () => {
    if (filling) return;
    filling = true;
    const turn = c.turn;
    for (let k = 1; k < all.length; k++) {
      if (urls[k]) continue;
      const r = await trial(all[k]).catch(() => null);
      if (!c.isConnected || turn !== c.turn) return;
      if (!r || !r.ok) break;
      urls[k] = (await r.json()).url;
      if (waits) waits();
    }
    filling = false;
  };
  const button = (cls, does) => {
    const b = el("button", cls);
    b.setAttribute("aria-label", after.length ? v.label : T`${v.label}、${ln.own ? T`書いたセリフ` : ln.dir || ln.text}`);
    b.onclick = () => { press(); if (does) does(); };
    b.innerHTML = `<span class="play">${svg("play")}</span>`;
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
  c.ready = (url, have = []) => {
    c.done = true;
    urls = [url, ...have.slice(1)];
    const mine = () => current && current.el === b;
    const b = button("hear", () => {
      if (after.length && mine() && !audio.paused) current.kept = true; else go(0, true);
      fill();
    });
    b.dataset.url = url;
    paintWave(b, url, words || ln.own ? url : v.url, all.length);
    if (after.length) hearOnHover(b, url, () => go(0, false), mine); else hearOnHover(b, url);
    name(b);
    return b;
  };
  // Nothing read of it yet, or not in these words any more.
  c.ask = () => {
    c.done = c.busy = filling = false;
    waits = null;
    c.turn++;
    const b = button("ask", v.url ? () => c.make(true) : null);
    b.disabled = !ln.text.trim() || !v.url;
    if (!words && v.url && !ln.own) paintWave(b, "", v.url);
    name(b);
  };
  // False when it failed or is not on the page any more.
  c.make = async hand => {
    if (c.done || c.busy) return true;
    c.busy = true;
    const turn = c.turn;
    button("ask busy", null).append(el("span", "", T`生成中…`));
    // Not `send`: 321CUE does not wait to end for a voice to be made.
    const r = await trial(ln).catch(() => null);
    if (!c.isConnected || turn !== c.turn) return false;
    c.busy = false;
    if (!r || !r.ok) {
      const b = button("ask failed", () => c.make(true));
      b.append(el("span", "", T`生成できませんでした`));
      b.title = r ? await said(r) : T`321CUE から返事がありません`;
      return false;
    }
    const url = (await r.json()).url;
    if (turn !== c.turn) return false;
    c.ready(url);
    // Pressed to be heard, and the hand is still there.
    if (hand && (c.matches(":hover") || ln.own)) go(0, true);
    fill();
    return true;
  };
  c.ask();
  return c;
}
// Those read before are there at once; the first `auto` of the others are read by themselves.
function fillCells(p, v, says, cells, auto) {
  const turns = cells.map(c => c.turn);
  send("POST", personApi(p.name, "trials"), { seed: v.seed, params: v.params, lines: says.map(l => [l.dir, l.text]) }).then(async r => {
    const have = r.ok ? (await r.json()).have : [];
    cells.forEach((c, i) => { if (!c.done && !c.busy && c.turn === turns[i] && have[i]) c.ready(have[i], have); });
    for (const c of cells.slice(0, auto)) if (!c.isConnected || !await c.make(false)) return;
  });
}
const saysKey = (p, says, v) => [p.name, v.model, paramsOf(p), says];
// The lines the persona speaks, in the voice it has on, else its own: the one written here, then the
// set's.
function paintSays(p, given) {
  const box = $("p-lines"), c = casting(p) ? wornBy(p) : null;
  const key = JSON.stringify([c ? c.seed : p.voice_url, ...saysKey(p, given, c || p)]);
  if (box.dataset.key !== key) {
    // Its own voice changed here, and not only opened: read anew by itself, if takes are made so.
    const auto = !c && box.dataset.who === p.name && box.dataset.voice !== String(p.voice_url) && state.auto;
    box.dataset.key = key;
    box.dataset.who = p.name;
    if (!c) box.dataset.voice = p.voice_url;
    const v = { seed: c ? c.seed : null, url: c ? c.url : p.voice_url, label: p.name, params: paramsOf(p) };
    const cells = given.map(ln => sayCell(p, v, ln, true, () => {}));
    box.replaceChildren(...cells);
    ownCell = sayCell(p, v, own, false, saveOwn);
    $("p-own-say").replaceChildren(ownCell);
    if (v.url) {
      const all = own.text.trim() ? [own, ...given] : given;
      fillCells(p, v, all, all === given ? cells : [ownCell, ...cells], auto ? all.length : 0);
    }
  }
  paintSaid();
  $("p-own-text").placeholder = p.voice_url || c ? T`セリフを書くと、${p.name}の声で聴けます` : T`セリフを書くと、候補の声で聴けます`;
}
// Which of the lines a candidate is speaking.
function paintSaid() {
  const k = current && sounds() && current.say !== undefined ? current.say - (own.text.trim() ? 1 : 0) : -1;
  [...$("p-lines").children].forEach((x, i) => x.classList.toggle("on", i === k));
}
for (const e of ["play", "pause", "ended"]) audio.addEventListener(e, paintSaid);
function saveOwn() {
  clearTimeout(ownWait);
  const p = person, free = own.text || own.dir ? [own.dir, own.text] : [];
  if (!p || String(free) === String(p.free || [])) return;
  p.free = free;
  return api("PATCH", personApi(p.name), { free });
}
// Written: what was made of the words before is not theirs any more. Once the hand rests, it is kept,
// looked up, and spoken by the candidates.
$("p-own-text").oninput = () => {
  if (!person || !ownCell) return;
  own.text = $("p-own-text").value.replace(/\s*\n\s*/g, " ").trim();
  ownCell.ask();
  clearTimeout(ownWait);
  ownWait = setTimeout(settleOwn, 400);
};
$("p-own-text").onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); settleOwn(); ownCell.firstChild.click(); } };
// Its acting is shown and chosen as a script line's is, in the same window.
function paintOwnDir() {
  const b = $("p-own-dir");
  if (own.dir) b.replaceChildren(actingName(own.dir));
  else b.innerHTML = svg("plus") + T`演技`;
  b.setAttribute("aria-label", own.dir ? T`演技：${own.dir}` : T`演技を付ける`);
}
loadPalette("acting").then(paintOwnDir);
// The press is kept from the page, which would close the window before a second press on this does.
$("p-own-dir").onmousedown = e => { e.preventDefault(); e.stopPropagation(); };
$("p-own-dir").onclick = e => {
  const b = $("p-own-dir"), open = selbar.classList.contains("asking");
  hidePop();
  closeSelbar(true);
  if (open || !person) return;
  const close = () => { closeSelbar(true); if (!e.detail) b.focus(); };
  const done = label => { close(); own.dir = label; paintOwnDir(); ownCell.ask(); settleOwn(); };
  selbar.textContent = "";
  selbar.className = "asking picker";
  // Around the acting and its words together, so the window covers neither.
  const r = b.getBoundingClientRect();
  selbar.anchor = { left: r.left + 6, right: r.right, top: r.top, bottom: $("p-own-text").getBoundingClientRect().bottom };
  candidatePicker(selbar, "acting", T`このセリフの演技`, c => done(c.label), own.dir ? () => done("") : null, own.dir, { alone: true, onFree: done, onCancel: close, onBack: close });
};
function settleOwn() {
  if (!person) return;
  saveOwn();
  const c = casting(person) ? wornBy(person) : null;
  if (own.text && (c || person.voice_url)) fillCells(person, { seed: c ? c.seed : null, params: paramsOf(person) }, [own], [ownCell], 0);
  paintPerson(false);
}
// Four voices to choose from, each in its place, speaking the lines below. Pressed, one is put on the
// persona; the pin keeps one when the others are shuffled. The one made the persona's goes up to it,
// and its voice so far comes down where that was.
function paintCandidates(p, ln, h) {
  const box = $("p-cands");
  const wait = h && h.preparing ? T`準備中` : T`生成中…`;
  while (box.children.length < 4) box.append(el("div", "slot"));
  const none = !p.making.length && !p.candidates.some(c => c.seed !== p.chosen);
  box.classList.toggle("none", none);
  // Told apart only when voices of more than one model stand side by side.
  const mixed = new Set(p.candidates.filter(c => c.seed !== p.chosen).map(c => c.model)).size > 1;
  box.dataset.say = none ? T`ここに、${p.name}の声の候補が並びます` : "";
  for (let k = 0; k < 4; k++) {
    const making = p.making.includes(k);
    // Personas made before had the voice in use among the four as well.
    const c = making ? null : p.candidates.find(x => x.seed % 10 === k && x.seed !== p.chosen);
    const slot = box.children[k];
    const key = JSON.stringify(c ? [c.seed, ...saysKey(p, ln, c)] : making && wait);
    if (slot.dataset.key !== key) {
      // Just made from words: it speaks the lines to be heard by.
      const fresh = c && !c.file && slot.dataset.who === p.name && slot.dataset.key === JSON.stringify(wait) ? 1 : 0;
      slot.dataset.who = p.name;
      slot.dataset.key = key;
      slot.replaceChildren();
      if (making) slot.append(Object.assign(el("div", "cand wait"), { innerHTML: `<span>${wait}</span>` }));
      if (c) {
        const v = { ...c, label: T`候補${k + 1}`, params: paramsOf(p) };
        const cell = sayCell(p, v, ln[0], false, () => { worn = c.seed; paintPerson(false); }, ln.slice(1)), hold = el("button", "hold");
        cell.dataset.seed = c.seed;
        cell.onmouseenter = cell.onmouseleave = paintFace;
        hold.innerHTML = svg("pin");
        hold.dataset.tip = T`保留`;
        hold.setAttribute("aria-label", T`保留`);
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
let taking = false;   // the chosen voice is being put on: until it is seen on the persona, none is chosen
$("p-take").onclick = async () => {
  const p = person, c = p && wornBy(p);
  if (!c && !tuned) return;
  // As they are changed one by one: what is not there any more is null.
  const params = tuned ? { ...Object.fromEntries(Object.keys(p.params).map(k => [k, null])), ...tuned } : undefined;
  $("p-take").disabled = taking = true;
  try {
    if (!await (c ? api("POST", personApi(p.name, "fix"), { seed: c.seed, params }) : api("PATCH", personApi(p.name), { params }))) { $("p-take").disabled = false; return; }
    await flyVoice();
    if (!person || person.name !== p.name) return;
    changing = false;
    worn = tuned = null;
    if (fromScript) { location.hash = "#/"; showChanged(p.name); }
    else await reloadPerson();
  } finally { taking = false; }
};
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
// The picture and colour: the pictures added and +, then colours.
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
  const mine = el("div", "faces-grid");
  for (const im of images) {
    const b = cell(cur === im.id, b => { const i = el("img"); i.src = im.url; i.alt = ""; b.appendChild(i); }, () => set({ image: cur === im.id ? "" : im.id }));
    const x = el("span", "x", "✕");
    x.setAttribute("aria-label", T`この画像を削除`);
    x.onclick = async ev => {
      ev.stopPropagation();
      if (await api("DELETE", `/api/images/${encodeURIComponent(im.id.slice("images/".length))}`)) { await refresh(false); await reloadPerson(); paintFaces(); }
    };
    b.appendChild(x);
    mine.appendChild(b);
  }
  const add = el("button", "face add");
  add.innerHTML = svg("plus");
  add.setAttribute("aria-label", T`画像を追加`);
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
  pop.append(mine, colors);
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
  if (!r.ok) flash(await said(r));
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
  let got, asked;
  // As it is once all that was changed here is in.
  do {
    await (asked = personSaving);
    const res = await fetch(personApi(name));
    if (!res.ok || name !== personName) return;
    got = await res.json();
  } while (asked !== personSaving);
  if (name !== personName) return;
  // Written anew by someone else, and not touched here: shown.
  const box = $("p-caption");
  if (person && person.name === name && box.value === person.voice_caption && box.value !== got.voice_caption) box.value = got.voice_caption;
  person = got;
  paintPerson(false);
}
// What is changed of a persona goes one after another; one that is refused does not stop the next.
let personSaving = Promise.resolve(true);
function personInTurn(f) { return (personSaving = personSaving.then(f).catch(err => { console.error(err); return false; })); }
// False when it was refused.
async function savePersonFields() {
  if (!person) return true;
  const p = person, was = p.voice_caption, voice_caption = $("p-caption").value;
  if (voice_caption === was) return personSaving;
  p.voice_caption = voice_caption;
  return personInTurn(async () => {
    const ok = await api("PATCH", personApi(p.name), { voice_caption });
    if (!ok) p.voice_caption = was;
    return ok;
  });
}
$("p-caption").addEventListener("blur", savePersonFields);
// Rename where the name is shown: Enter or leaving the name.
async function renamePerson() {
  if (!person) return;
  const old = person.name;
  const name = $("p-name").textContent.trim();
  if (!name || name === old) { $("p-name").textContent = old; return; }
  const res = await send("POST", personApi(old, "rename"), { name });
  if (!res.ok) { flash(await said(res)); $("p-name").textContent = old; return; }
  const r = await res.json();
  const left = r.left.length ? T`。${r.left.map(f => T`「${stemOf(f)}」`).join(LANG === "ja" ? "" : ", ")}は読み込めず、変更していません` : "";
  flash(T`「${old}」を「${name}」に変更しました${r.lines ? T`（台本${r.scripts}本の${r.lines}行も変更）` : ""}${left}`, left ? 8000 : undefined);
  location.hash = personPage(name);
  // The steps of the open script have the old name, which is nobody's now.
  await refresh(false).catch(console.error);
  undoStack.length = redoStack.length = 0;
}
$("p-name").addEventListener("keydown", e => { if (!e.isComposing && e.key === "Enter") { e.preventDefault(); $("p-name").blur(); } if (e.key === "Escape") { $("p-name").textContent = person.name; $("p-name").blur(); } });
$("p-name").addEventListener("blur", renamePerson);
$("p-delete").onclick = async () => {
  if (!person) return;
  if (!confirm(T`「${person.name}」を削除しますか？\n声のファイルは保管され、台本の行もそのまま残ります。`)) return;
  if (await api("DELETE", personApi(person.name))) location.hash = "#/people";
};
// Help with writing the voice: words to put in the field, by kind, in the order Irodori's guide
// (docs/inference.md, "Voice caption") names them by weight. How it is spoken (feelings, pace) is
// not the voice's, and is left out, as the guide asks. [what stands in the menu, what is written].
// In the page's language: the model takes a description in either.
const VOICE_WORDS = LANG === "ja" ? [
  ["性別", ["女性", "男性", "中性的"].map(w => [w, w])],
  ["年齢", ["子ども", "若い", "大人", "中年", "年配"].map(w => [w, w])],
  ["高さ", [["高い", "高い声"], ["やや高い", "やや高い声"], ["中くらい", "中くらいの高さ"], ["やや低い", "やや低い声"], ["低い", "低い声"], ["とても低い", "とても低い声"]]],
  ["響き", ["明るい", "軽い", "空気を含んだ", "細い", "温かい", "豊かな", "暗い", "鼻にかかった", "胸に響く", "頭に響く"].map(w => [w, w.endsWith("響く") ? `${w}声` : `${w}響き`])],
  ["質感", [["澄んだ", "澄んだ声"], ["なめらか", "なめらかな声"], ["やわらかい", "やわらかい声"], ["息まじり", "息まじりの声"], ["ハスキー", "ハスキーな声"], ["かすれた", "かすれた声"], ["ざらついた", "ざらついた声"], ["張りつめた", "少し張りつめた声"]]],
] : [
  ["Gender", ["Woman", "Man", "Androgynous"].map(w => [w, w])],
  ["Age", ["Child", "Young", "Adult", "Middle-aged", "Elderly"].map(w => [w, w])],
  ["Pitch", ["High", "Mid-high", "Mid", "Low-to-mid", "Low", "Deep"].map(w => [w, `${w.toLowerCase()} pitch`])],
  ["Resonance", ["Bright", "Light", "Airy", "Thin", "Warm", "Full", "Dark", "Nasal", "Chest", "Head"].map(w => [w, `${w.toLowerCase()} resonance`])],
  ["Texture", ["Clear", "Smooth", "Soft", "Breathy", "Husky", "Raspy", "Gravelly", "Slightly strained"].map(w => [w, `${w.toLowerCase()} texture`])],
];
const [[SEX, [[WOMAN], [MAN], [NEITHER]]], [AGE, [[CHILD]]], [PITCH]] = VOICE_WORDS;
// 性別 and 年齢 make one word between them: 若い女性, 少年, 大人の声; young woman, boy, adult voice.
function whoWord(sex, age) {
  if (LANG !== "ja") {
    if (!sex && !age) return "";
    if (age === CHILD) return sex === WOMAN ? "girl" : sex === MAN ? "boy" : sex ? "androgynous child" : "child";
    return [sex === NEITHER && sex, age, sex === WOMAN || sex === MAN ? sex : "voice"].filter(Boolean).join(" ").toLowerCase();
  }
  const a = !age ? "" : age === "若い" ? age : `${age}の`;
  if (!sex) return age && `${a}声`;
  if (sex === "中性的") return `中性的な${a}声`;
  return age === "子ども" ? (sex === "女性" ? "少女" : "少年") : a + sex;
}
// Every word that can be written, to its kind (性別 and 年齢 are one, 1) and the buttons it lights.
const VOICE_KIND = new Map(VOICE_WORDS.slice(2).flatMap(([kind, ws], k) => ws.map(([b, w]) => [w, { at: k + 2, on: { [kind]: b } }])));
for (const [sex] of [[""], ...VOICE_WORDS[0][1]]) for (const [age] of [[""], ...VOICE_WORDS[1][1]]) if (sex || age) VOICE_KIND.set(whoWord(sex, age), { at: 1, on: { [SEX]: sex, [AGE]: age } });
const CAPTION_SEP = LANG === "ja" ? /([、。,，\s]+)/ : /(\s*[,.](?:\s+|$))/, CAPTION_AND = LANG === "ja" ? "、" : ", ";
// A 性別 inside a sentence written by hand: 二十代の女性の声.
const SEX_BY_HAND = LANG === "ja" ? /(女性|男性|少女|少年)(の?)/ : /\b(woman|man|girl|boy)\b()/, SEX_OF = { 女性: "女性", 少女: "女性", 男性: "男性", 少年: "男性", woman: "Woman", girl: "Woman", man: "Man", boy: "Man" };
const NEITHER_BY_HAND = LANG === "ja" ? no => (no ? "中性的な" : "中性的な声") : () => "androgynous person";
const sexByHand = text => !text.split(CAPTION_SEP).some(w => VOICE_KIND.has(w) && VOICE_KIND.get(w).at === 1) && text.match(SEX_BY_HAND);
// The words standing in a description, each as "kind word".
function voiceWordsIn(text) {
  const own = sexByHand(text);
  return new Set([...(own ? [`${SEX} ${SEX_OF[own[1]]}`] : []), ...text.split(CAPTION_SEP).flatMap(w => (VOICE_KIND.has(w) ? Object.entries(VOICE_KIND.get(w).on).map(x => x.join(" ")) : []))]);
}
// The description with a button pressed: its word put in its kind's place, or taken out if it is
// there. A voice has one 性別, one 年齢 and one 高さ, so another takes the place of the one there.
function pressVoiceWord(text, kind, button) {
  // Written by hand, it is changed where it stands, and never taken out of its sentence.
  if (kind === SEX && sexByHand(text)) return text.replace(SEX_BY_HAND, (all, word, no) => (SEX_OF[word] === button ? all : button === NEITHER ? NEITHER_BY_HAND(no) : whoWord(button, /^(少|girl|boy)/.test(word) ? CHILD : "") + no));
  const parts = text.trim().split(CAPTION_SEP), find = f => parts.findIndex(w => VOICE_KIND.has(w) && f(VOICE_KIND.get(w)));
  let at, word, k;
  if (kind === SEX || kind === AGE) {
    at = 1;
    k = find(x => x.at === 1);
    const now = k < 0 ? { [SEX]: "", [AGE]: "" } : { ...VOICE_KIND.get(parts[k]).on };
    now[kind] = now[kind] === button ? "" : button;
    word = whoWord(now[SEX], now[AGE]);
  } else {
    word = VOICE_WORDS.find(x => x[0] === kind)[1].find(x => x[0] === button)[1];
    at = VOICE_KIND.get(word).at;
    k = kind === PITCH ? find(x => x.at === at) : parts.indexOf(word);
    if (parts[k] === word) word = "";
  }
  if (k >= 0) {
    if (word) parts[k] = word;
    else parts.splice(k, 2);
    return parts.join("").replace(/^[、。,，.\s]+|[、,，\s]+$/g, "");
  }
  const before = parts.findLastIndex(w => VOICE_KIND.has(w) && VOICE_KIND.get(w).at <= at), after = find(x => x.at > at);
  if (before >= 0) parts.splice(before + 1, 0, CAPTION_AND, word);
  else if (after >= 0) parts.splice(after, 0, word, CAPTION_AND);
  else return text.trim() + (/[^、。,，.\s]\s*$/.test(text) ? CAPTION_AND : LANG !== "ja" && text.trim() ? " " : "") + word;
  return parts.join("");
}
// ^ tools/voice_words_check.mjs reads down to here.
// A kind to a button at the foot of the field; its words in a menu under it, those written ticked.
for (const [kind, ws] of VOICE_WORDS) {
  const b = el("button");
  b.innerHTML = svg("plus") + kind;
  b.setAttribute("aria-haspopup", "menu");
  // The caret stays in the field.
  b.onmousedown = e => e.preventDefault();
  b.onclick = () => {
    const open = document.querySelector(".menu");
    hidePop();
    if (open && open.of === b) return;
    const fill = menu => {
      const on = voiceWordsIn($("p-caption").value);
      menu.replaceChildren();
      for (const [word] of ws) opt(menu, word, () => {
        $("p-caption").value = pressVoiceWord($("p-caption").value, kind, word);
        captionWritten();
        savePersonFields();
        // Of 響き and 質感 there can be several.
        if (kind !== SEX && kind !== AGE && kind !== PITCH) fill(menu); else hidePop();
      }, { tick: on.has(`${kind} ${word}`) });
    };
    const menu = showMenu(b.getBoundingClientRect(), fill);
    menu.of = b;
    menu.onmousedown = e => e.preventDefault();
  };
  $("p-words").append(b);
}
function captionWritten() {
  makeError = "";
  if (person) paintPerson(false);
}
$("p-caption").addEventListener("input", captionWritten);
for (const b of $("p-how").children) b.onclick = () => {
  if (!person || b.hasAttribute("aria-disabled")) return;
  personHow.set(person.name, b.dataset.how);
  paintPerson(false);
};
$("p-change").onclick = () => {
  if (!person) return;
  changing = true;
  makeError = "";
  paintPerson(false);
};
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
    if (!r.ok) throw new Error(await said(r));
    if (cut) flash(T`最初の${OWN_MAX_SECONDS}秒だけを使用します`);
    reloadPerson();
  } catch (e) {
    makeError = e instanceof DOMException || e.name === "EncodingError" ? T`この音声ファイルは読み込めません` : String(e.message || e);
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
  if (!await savePersonFields()) return;
  const res = await send("POST", personApi(person.name, "candidates"), {});
  makeError = res.ok ? "" : await said(res);
  reloadPerson();
};
