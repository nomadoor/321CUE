// The demonstration: a hand drawn on the page does what a person's would, on the app itself.
"use strict";
{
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
      for (const n of was) if (!now.includes(n)) { fire(n, MouseEvent, "mouseleave", { bubbles: false }); n.classList.remove("demo-over"); }
      under = t;
      for (const n of now) if (!was.includes(n)) { fire(n, MouseEvent, "mouseenter", { bubbles: false }); n.classList.add("demo-over"); }
      fire(t, MouseEvent, "mouseover");
    }
    fire(captured || t, PointerEvent, "pointermove", { buttons });
    fire(t, MouseEvent, "mousemove", { buttons });
  }
  // A made-up press has no pointer to hold: the moves go to whoever asked for them.
  let captured = null;
  const holds = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = function (id) { if (on) captured = this; else holds.call(this, id); };
  // The hand types into real fields: a phone would bring up its keyboard for each of them.
  const hush = n => { n.inputMode = "none"; };
  addEventListener("focusin", e => { if (on) hush(e.target); }, true);   // a selection put in a line gives it the caret too
  // The page around is not scrolled, and hears nothing of where the caret goes.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (o) {
    if (booting) return;   // opened in a page being read: the keyboard stays there
    if (!on) return focus.call(this, o);
    hush(this);
    focus.call(this, { ...o, preventScroll: true });
    if (!document.hasFocus()) this.dispatchEvent(new FocusEvent("focus"));
  };
  const into = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (o) { if (!on) into.call(this, o); };

  // While the demonstration goes on, sound is on or off by how it was started. Off, the timeline is
  // played on a clock that makes no sound: a browser holds back a real one until the page is pressed.
  const silent = () => {
    const node = () => ({ gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} });
    return { state: "running", destination: null, get currentTime() { return performance.now() / 1000; }, createGain: node, createBufferSource: node, decodeAudioData: b => new OfflineAudioContext(1, 1, 24000).decodeAudioData(b) };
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

  const SLOW = 40000; // a voice may still be on its way over a slow line, or the sound may start late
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
    async function type(s) { for (const c of s) { document.execCommand("insertText", false, c); await rest(/[。、]/.test(c) ? 230 : 95); } }
    const key = k => fire(document.activeElement, KeyboardEvent, "keydown", { key: k });
    // The take is rested on until it has been said.
    async function hear(n) { await glide(spot(n, .55, .8)); await until(() => current && !audio.paused, 3000).catch(e => { if (e === GONE) throw e; }); await until(() => audio.paused || audio.ended, SLOW); await rest(250); }
    const cells = i => rows[i].el.querySelectorAll(".cell.ready");
    return { rest, until, spot, glide, down, up, press, type, key, hear, cells };
  }

  const SHOW = {
    async write({ rest, until, press, type, key, hear, cells, spot, glide }) {
      say(L("セリフを書く", "Write a line: “You could have woken me up, you know.”"));
      const t = rows[3].el.querySelector(".text");
      await press(t, .55, .7);
      placeCaret(t, t.textContent.length);
      key("Enter");
      await rest(450);
      await type("ていうか、起こしてよ。");
      await rest(450);
      say(L("改行すると、声が4つできる", "Press Enter to get four takes"));
      key("Enter");
      await glide(spot(rows[4].el.querySelector(".side"), .3, 1.6));
      await until(() => cells(4).length === 4);
      await rest(350);
      say(L("カーソルをのせると聴ける", "Hover over a take to hear it"));
      await hear(cells(4)[0]);
      await hear(cells(4)[1]);
      await hear(cells(4)[2]);
      say(L("押すと、そのテイクに決まる", "Click a take to use it"));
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
        await until(() => rows[0].raw.includes(`(${word})`) && cells(0).length === 4 && cells(0)[0].dataset.url.includes(DEMO.voicesOf(rows[0].raw)[0].f));
      };
      const text = () => rows[0].el.querySelector(".text");
      say(L("演技をつけない声", "With no acting: “Fine, do what you want. But do come home, okay?”"));
      await hear(cells(0)[0]);
      say(L("行全体に「怒って」をつける", "Make the whole line “furious, shouting”"));
      await press(rows[0].el.querySelector(".lineact > .in"), .5);
      await pick("anger", named("怒って"));
      await hear(cells(0)[0]);
      say(L("後半だけを選んで、「泣きそうに」をつける", "Select just the second half and make it “tearful, trembling”"));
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
      const button = () => !selbar.hidden && [...selbar.querySelectorAll("button")].find(b => b.textContent === T`演技` && !b.disabled);
      await until(button);
      await rest(400);
      await press(button());
      await pick("sadness", named("泣きそうに"));
      await hear(cells(0)[0]);
      await rest(400);
    },
    async filler({ rest, until, press, type, hear, cells, glide, spot }) {
      const t = rows[0].el.querySelector(".text");
      say(L("フィラーを入れる前の声", "Before the filler: “Oh, all right. Just this once.”"));
      await hear(cells(0)[0]);
      say(L("（ を打って、「くすくす」を選ぶ", "Type ( and pick “soft breathy giggle”"));
      await press(t, .55);
      placeCaret(t, t.textContent.indexOf("今回"));   // at the head of a line “(” offers its acting
      await rest(300);
      await type("(");
      const giggle = () => [...document.querySelectorAll(".ac-item")].find(b => b.textContent === named("くすくす"));
      await until(giggle);
      await rest(900);
      await press(giggle(), .3);
      await rest(500);
      document.activeElement.blur();
      await glide(spot(rows[0].el.querySelector(".side"), .3, 1.6));
      await until(() => cells(0).length === 1 && cells(0)[0].dataset.url.includes(DEMO.voicesOf(rows[0].raw)[0].f));
      say(L("書いた場所で、くすくす笑う", "She giggles right where you wrote it"));
      await hear(cells(0)[0]);
      await rest(400);
    },
    async text({ rest, until, press, glide, type, hear, cells }) {
      const word = `(${named("笑いながら")})`, name = "@ニナ";
      say(L("最後の行には、演技がついていない", "The last line has no acting: “Let's walk, then.”"));
      await hear(cells(5)[0]);
      say(L("「テキスト」を押すと、台本の中身が見える", "Click “Text” to see what's inside the script"));
      await press(document.querySelector('#view [data-view="text"]'));
      await until(() => view === "text" && plainBack.querySelectorAll(".ln").length > 5);
      await rest(1500);
      say(L(`名前のすぐあとに、「${word}」と書く`, `Write “${word}” right after the name`));
      const line = plainBack.querySelectorAll(".ln")[5], head = document.createRange();
      head.selectNodeContents(line.firstChild);
      await glide([head.getBoundingClientRect().right, line.getBoundingClientRect().top + 18]);
      const at = plain.value.lastIndexOf(name) + name.length;
      plain.focus();
      plain.setSelectionRange(at, at);
      await rest(400);
      await type(word);
      await rest(700);
      say(L("「リッチ」に戻すと、演技がついている", "Back in “Rich”, the line has its acting"));
      await press(document.querySelector('#view [data-view="rich"]'));
      document.activeElement.blur();   // the line with the caret shows its marks
      await until(() => view === "rich" && rows[5].raw.includes(word) && cells(5).length === 4);
      await rest(500);
      say(L("声も、笑いながらの言い方に変わる", "Now she laughs as she says it"));
      await hear(cells(5)[0]);
      await rest(400);
    },
    async agent({ rest, until, press, hear, cells, chat }) {
      const ask = async words => { for (const c of words) { chat.type(c); await rest(L(75, 32)); } await rest(400); chat.send(); await rest(1200); };
      const ready = async i => { await until(() => rows[i] && cells(i).length === 4 && cells(i)[0].dataset.url.includes(DEMO.voicesOf(rows[i].raw)[0].f)); editor.scrollTop = editor.scrollHeight; await rest(300); };
      const asks = how => `@ニナ(${how}) ねえ、その手に持ってるの、何？`;
      say(L("続きを頼む", "Ask for the next lines"));
      await ask(L("この続きを書いて。演技もつけて", "Write the next lines, with acting"));
      say(L("エージェントが台本に書くと、声ができる", "The agent writes in the script, and the voices follow"));
      chat.wrote(DEMO.agent([asks("呆れて"), "@イチ(慌てて) あっ、鍵だ。"]));
      await ready(5);
      chat.reply(L("2行書きました。鍵は、イチがずっと手に持っていたことにしました。", "I added two lines. It turns out イチ had the key in his hand all along."));
      await rest(900);
      say(L("聴いて、直したいところを伝える", "Listen, then say what to change: “Hey, what's that in your hand?” “Oh, the key.”"));
      await hear(cells(4)[0]);
      await hear(cells(5)[0]);
      await ask(L("ニナは、もっと楽しそうに", "Make ニナ sound more amused"));
      chat.wrote(DEMO.agent([asks("笑いながら")], 4));
      await ready(4);
      chat.reply(L("ニナの演技を「笑いながら」に変えました。", `I changed ニナ's acting to “${named("笑いながら")}”.`));
      await rest(700);
      say(L("聴きくらべて、声を決める", "Compare the takes and choose one"));
      await hear(cells(4)[0]);
      await hear(cells(4)[1]);
      await press(cells(4)[1], .55, .8);
      await rest(900);
    },
    async timeline({ rest, until, press, glide, spot, down, up }) {
      const clip = () => document.querySelectorAll("#tl-canvas .clip")[1];
      say(L("2つのセリフを聴いてみる", "Listen to two lines"));
      await press($("tl-play"));
      await until(() => scene && scene.at, SLOW);
      // Stopped in the quiet at the end of the second, before a sound of the third.
      const end = scene.parts[1].end;
      await glide(spot($("tl-stop")));
      await until(() => !scene || sceneTime() > end - .35, SLOW);
      await press($("tl-stop"));
      await rest(400);
      say(L("2つめを右へずらして、間を空ける", "Drag the second one right to add a pause"));
      const p = spot(clip(), .5);
      await glide(p);
      await rest(150);
      down();
      await rest(100);
      await glide([p[0] + 1.5 * PPS, p[1]], 1, 2.2);
      await rest(500);
      up();
      await rest(600);
      say(L("もう一度聴くと、間が変わっている", "Listen again: the pause is longer"));
      await press($("tl-play"));
      await until(() => scene && scene.at, SLOW);
      await until(() => !scene, SLOW);
      await rest(300);
    },
  };

  async function put() {
    stopAll();
    closeSelbar(true);
    if (document.activeElement) document.activeElement.blur();
    getSelection().removeAllRanges();
    if (view !== "rich") await setView("rich");
    DEMO.reset();
    undoStack.length = redoStack.length = 0;
    tlTime = 0;
    await refresh(true);
    paintPlayhead();
  }
  // Ends with "done" (shown to its end), "stopped" (the person took over) or "failed".
  async function play({ loud: yes, onsay, chat }) {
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
      const s = { ...steps(me), chat };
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
    document.querySelectorAll('[inputmode="none"]').forEach(n => n.removeAttribute("inputmode"));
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
  Object.assign(DEMO, { play, end, sounding, sound: setSound, volume, showing: () => on });
  Object.defineProperty(DEMO, "ready", { get: () => !booting });
  const opened = setInterval(() => { if (typeof viewReady !== "undefined" && viewReady) { clearInterval(opened); setTimeout(() => { booting = false; }, 200); } }, 50);
}
