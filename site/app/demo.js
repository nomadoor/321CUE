// The demonstration: a hand drawn on the page does what a person's would, on the app itself.
"use strict";
{
  // The voices here are files of the site's own: whose they are is told by their names.
  personaOfUrl = url => /^voices\/8/.test(url || "") ? CASTING.name : null;
  // The persona's face follows the voice under the hand: the drawn one too.
  $("p-cands").querySelector = function (s) { return Element.prototype.querySelector.call(this, on ? s.replace(":hover", ".demo-over") : s); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const hand = document.createElement("div");
  hand.id = "demo-hand";
  hand.innerHTML = '<svg viewBox="0 0 16 20" width="20" height="25"><path d="M2 1.5v14l3.6-3.2 2.3 5.4 2.6-1.1-2.3-5.3 4.8-.3z" fill="#fff" stroke="#000" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  hand.hidden = true;
  document.body.append(hand);
  let booting = true, run = 0, on = false, x = 0, y = 0, under = null, say = () => {};
  const GONE = Symbol();
  const chain = n => { const a = []; for (; n; n = n.parentElement) a.push(n); return a; };
  const fire = (t, C, type, more) => t && t.dispatchEvent(new C(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, buttons: 0, pointerId: 1, detail: 1, view: window, ...more }));
  function moved(buttons = 0) {
    hand.style.transform = `translate(${x}px, ${y}px)`;
    const t = document.elementFromPoint(x, y);
    if (t !== under) {
      const was = chain(under), now = chain(t);
      for (const n of was) if (!now.includes(n)) { n.classList.remove("demo-over"); fire(n, MouseEvent, "mouseleave", { bubbles: false }); }
      under = t;
      for (const n of now) if (!was.includes(n)) { n.classList.add("demo-over"); fire(n, MouseEvent, "mouseenter", { bubbles: false }); }
      fire(t, MouseEvent, "mouseover");
    }
    fire(captured || t, PointerEvent, "pointermove", { buttons });
    fire(t, MouseEvent, "mousemove", { buttons });
  }
  // A made-up press has no pointer to hold: the moves go to whoever asked for them.
  let captured = null;
  const holds = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = function (id) { if (on) captured = this; else holds.call(this, id); };
  // The page around is not scrolled, and hears nothing of where the caret goes.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (o) {
    if (booting) return;   // opened in a page being read: the keyboard stays there
    if (!on) return focus.call(this, o);
    focus.call(this, { ...o, preventScroll: true });
    if (!document.hasFocus()) this.dispatchEvent(new FocusEvent("focus"));
  };
  const into = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (o) { if (!on) into.call(this, o); };

  // While the demonstration goes on, sound is on or off by how it was started. Off, the timeline is
  // played on a clock that makes no sound: a browser holds back a real one until the page is pressed.
  const silent = () => {
    const node = () => ({ gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} });
    return { state: "running", destination: null, get currentTime() { return performance.now() / 1000; }, createGain: node, createBufferSource: node, decodeAudioData: async () => ({}) };
  };
  let loud = false;
  // Turned off while something sounds, it goes on in silence; turned on, what comes next sounds.
  function setSound(yes) {
    if (loud === yes) return;
    loud = yes;
    audio.muted = MUTED || !yes;
    if (!yes && scene) {
      if (scene.master) scene.master.gain.value = 0;
      const over = setInterval(() => { if (scene) return; clearInterval(over); if (!loud) sound(false); }, 50);
      return;
    }
    sound(yes);
  }
  function sound(yes) { stopAll(); audio.muted = MUTED || !yes; bufCache.clear(); actx = yes ? null : silent(); }

  function steps(me) {
    const alive = () => { if (me !== run) throw GONE; };
    const rest = async ms => { await wait(ms); alive(); };
    const until = async (f, ms = 8000) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) throw new Error("the demonstration waited too long"); await rest(50); } return f(); };
    const spot = (n, fx = .5, fy = .5) => { const r = n.getBoundingClientRect(); return [r.left + r.width * fx, r.top + r.height * fy]; };
    async function glide([tx, ty], buttons = 0, slow = 1) {
      const x0 = x, y0 = y, far = Math.hypot(tx - x0, ty - y0), ms = Math.min(900, 260 + far * 1.1) * slow, t0 = performance.now();
      for (let k = 0; k < 1;) {
        await new Promise(r => { requestAnimationFrame(r); });
        alive();
        k = Math.min(1, (performance.now() - t0) / ms);
        const e = k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
        x = x0 + (tx - x0) * e; y = y0 + (ty - y0) * e;
        moved(buttons);
      }
    }
    const down = () => { hand.classList.add("down"); captured = null; fire(under, PointerEvent, "pointerdown", { buttons: 1 }); fire(under, MouseEvent, "mousedown", { buttons: 1 }); };
    const up = () => {
      hand.classList.remove("down");
      // What was pressed may have been drawn anew under the hand: a press let go on it would reach no one.
      if (!under || !under.isConnected) under = document.elementFromPoint(x, y);
      fire(captured || under, PointerEvent, "pointerup");
      fire(under, MouseEvent, "mouseup");
      captured = null;
    };
    async function press(n, fx, fy) { await glide(spot(n, fx, fy)); await rest(120); down(); await rest(90); const t = under; up(); fire(t.isConnected ? t : under, MouseEvent, "click"); await rest(60); }
    async function type(s, ms = 95) { for (const c of s) { document.execCommand("insertText", false, c); await rest(/[。、]/.test(c) ? 230 : ms); } }
    const key = k => fire(document.activeElement, KeyboardEvent, "keydown", { key: k });
    // The take is rested on until it has been said.
    async function hear(n) { await glide(spot(n, .55, .8)); await until(() => current && !audio.paused, 3000).catch(e => { if (e === GONE) throw e; }); await until(() => audio.paused || audio.ended, 9000); await rest(250); }
    const cells = i => rows[i].el.querySelectorAll(".cell.ready");
    return { rest, until, spot, glide, down, up, press, type, key, hear, cells };
  }

  const SHOW = {
    async write({ rest, until, press, type, key, hear, cells, spot, glide }) {
      say("セリフを書く");
      const t = rows[3].el.querySelector(".text");
      await press(t, .55, .7);
      placeCaret(t, t.textContent.length);
      key("Enter");
      await rest(450);
      await type("ていうか、起こしてよ。");
      await rest(450);
      say("改行すると、声が4つできる");
      key("Enter");
      await glide(spot(rows[4].el.querySelector(".side"), .3, 1.6));
      await until(() => cells(4).length === 4);
      await rest(350);
      say("カーソルをのせると聴ける");
      await hear(cells(4)[0]);
      await hear(cells(4)[1]);
      await hear(cells(4)[2]);
      say("押すと、そのテイクに決まる");
      await press(cells(4)[2], .55, .8);
      await rest(900);
    },
    async acting({ rest, until, press, hear, cells, glide, spot, down, up }) {
      const pick = async (group, word) => {
        await until(() => !selbar.hidden && selbar.querySelector(".pk-item"));
        await rest(200);
        await press([...selbar.querySelectorAll(".pk-tab")].find(b => b.textContent === GROUP_EMOJI[group]));
        await rest(200);
        const list = selbar.querySelector(".pk-body").getBoundingClientRect();
        const item = [...selbar.querySelectorAll(".pk-item")].filter(b => b.textContent === word && b.getBoundingClientRect().bottom <= list.bottom && b.getBoundingClientRect().top >= list.top).pop();
        if (!item) throw new Error(`${word} is not in view`);
        await press(item, .4);
        await until(() => rows[0].raw.includes(`(${word})`) && cells(0).length === 4 && cells(0)[0].dataset.url.includes(CUE.voicesOf(rows[0].raw)[0].f));
      };
      const text = () => rows[0].el.querySelector(".text");
      say("演技をつけない声");
      await hear(cells(0)[0]);
      say("行全体に「怒って」をつける");
      await press(rows[0].el.querySelector(".lineact > .in"), .5);
      await pick("anger", "怒って");
      await hear(cells(0)[0]);
      say("後半だけを選んで、「泣きそうに」をつける");
      closeSelbar(true);
      await rest(200);
      const all = text().textContent, from = all.indexOf("でも"), to = all.lastIndexOf("。");
      const at = (n, fx) => spot({ getBoundingClientRect: () => rangeAt(text(), n, n + 1).getBoundingClientRect() }, fx);
      await glide(at(from, .05));
      await rest(150);
      down();
      await rest(100);
      await glide(at(to - 1, .95), 1, 1.8);
      await rest(200);
      up();
      const button = () => !selbar.hidden && [...selbar.querySelectorAll("button")].find(b => b.textContent === "演技" && !b.disabled);
      await until(button);
      await rest(400);
      await press(button());
      await pick("sadness", "泣きそうに");
      await hear(cells(0)[0]);
      await rest(400);
    },
    async filler({ rest, until, press, type, hear, cells, glide, spot }) {
      const t = rows[0].el.querySelector(".text");
      say("フィラーを入れる前の声");
      await hear(cells(0)[0]);
      say("（ を打って、「あくび」を選ぶ");
      await press(t, .1);
      placeCaret(t, 0);
      await rest(300);
      await type("(");
      const yawn = () => [...document.querySelectorAll(".ac-item")].find(b => b.textContent === "あくび");
      await until(yawn);
      await rest(600);
      await press(yawn(), .3);
      await rest(300);
      await type("ふわあ……");
      await rest(300);
      say("あくびをしてから、話しだす");
      document.activeElement.blur();
      await glide(spot(rows[0].el.querySelector(".side"), .3, 1.6));
      await until(() => cells(0).length === 4 && cells(0)[0].dataset.url.includes(CUE.voicesOf(rows[0].raw)[0].f));
      await hear(cells(0)[2]);
      await rest(400);
    },
    async timeline({ rest, until, press, glide, spot, down, up }) {
      const clip = () => document.querySelectorAll("#tl-canvas .clip")[1];
      say("2つのセリフを聴いてみる");
      await press($("tl-play"));
      await until(() => scene && scene.at, 8000);
      // Stopped in the quiet at the end of the second, before a sound of the third.
      const end = scene.parts[1].end;
      await glide(spot($("tl-stop")));
      await until(() => !scene || sceneTime() > end - .35, 15000);
      await press($("tl-stop"));
      await rest(400);
      say("2つめを右へずらして、間を空ける");
      const p = spot(clip(), .5);
      await glide(p);
      await rest(150);
      down();
      await rest(100);
      await glide([p[0] + 1.5 * PPS, p[1]], 1, 2.2);
      await rest(500);
      up();
      await rest(600);
      say("もう一度聴くと、間が変わっている");
      await press($("tl-play"));
      await until(() => scene && scene.at, 8000);
      await until(() => !scene, 30000);
      await rest(300);
    },
    async voice({ rest, until, press, type, glide, spot }) {
      const voices = () => [...document.querySelectorAll("#p-cands .say .hear")];
      const heard = () => current && !audio.paused;
      say("どんな声かを文章で書く");
      await press($("p-caption"), .3, .4);
      $("p-caption").focus();
      await rest(300);
      await type(CASTING.caption, 70);
      await rest(500);
      say("声の候補が4つできる");
      await press($("p-make"));
      await until(() => voices().length === 4);
      await rest(500);
      say("カーソルをのせて聴きくらべる");
      for (const k of [0, 1]) {
        await glide(spot(voices()[k], .5, .7));
        await until(heard, 3000);
        await until(() => !heard() || current.say > 0, 9000);
      }
      say("気に入った声を押す");
      await press(voices()[2], .5, .7);
      await until(heard, 3000);
      await until(() => current && current.say === 2, 12000);
      await until(() => !heard(), 6000);
      await rest(400);
      // Not pressed: the page would change to the persona's own, away from what was just shown.
      say("決めるときは「店長の声にする」を押す");
      await glide(spot($("p-take"), .5, .6));
      await rest(1500);
    },
  };

  async function put() {
    stopAll();
    closeSelbar(true);
    if (document.activeElement) document.activeElement.blur();
    getSelection().removeAllRanges();
    CUE.reset();
    undoStack.length = redoStack.length = 0;
    tlTime = 0;
    if (FIG === "voice") { person = null; await openPerson(CASTING.name); }
    await refresh(true);
    paintPlayhead();
  }
  // Ends with "done" (shown to its end), "stopped" (the person took over) or "failed".
  async function play({ loud: yes, onsay }) {
    const me = ++run;
    say = onsay || (() => {});
    on = true;
    sound(loud = yes);
    let how = "done";
    try {
      await put();
      if (me !== run) throw GONE;
      [x, y] = [innerWidth * .62, innerHeight * .8];
      hand.hidden = false;
      moved();
      const s = steps(me);
      await s.rest(500);
      await SHOW[FIG](s);
    } catch (e) {
      how = e === GONE ? "stopped" : "failed";
      if (how === "failed") console.error(e);
    }
    if (me === run) end();
    return how;
  }
  function end() {
    run++;
    under = null;
    hand.hidden = true;
    hand.classList.remove("down");
    document.querySelectorAll(".demo-over").forEach(n => n.classList.remove("demo-over"));
    sound(loud);
    if (document.activeElement) document.activeElement.blur();
    on = false;
    if (parent !== window) parent.focus();
  }
  // Keys pressed meanwhile were meant for the page around.
  addEventListener("keydown", e => {
    if (!on || !e.isTrusted) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const by = { ArrowDown: 60, ArrowUp: -60, PageDown: parent.innerHeight * .9, PageUp: -parent.innerHeight * .9, " ": parent.innerHeight * .9 }[e.key];
    if (by) parent.scrollBy({ top: by, behavior: "smooth" });
  }, true);
  // What sounds now, for the page's dots: [{url, t}] in seconds.
  function sounding() {
    if (scene && scene.at) { const t = sceneTime(); return scene.parts.filter(i => i.start <= t && t < i.end).map(i => ({ url: i.url, t: t - i.start })); }
    return current && !audio.paused ? [{ url: current.url, t: audio.currentTime }] : [];
  }
  // How loud, from the page around: the app's own level, not kept.
  function volume(v) { hearVol = v; audio.volume = hearLevel(); if (scene && scene.master && loud) scene.master.gain.value = MUTED ? 0 : hearLevel(); }
  Object.assign(CUE, { play, end, sounding, sound: setSound, volume, showing: () => on });
  Object.defineProperty(CUE, "ready", { get: () => !booting });
  const opened = setInterval(() => { if (viewReady) { clearInterval(opened); setTimeout(() => { booting = false; }, 200); } }, 50);
}
