// ---------- the reference video: follows the playhead, plays with the whole script ----------
const tv = $("tv");
let tvSrc = null;
function paintVideo() {
  const v = state && state.video;
  $("tv-empty").hidden = !!v;
  $("tv").hidden = !v;
  $("tv-swap").hidden = !v;
  $("tv-drop").hidden = !v;
  $("tv-name").textContent = v ? v.split(/[\\/]/).pop() : "";
  const src = v ? `/video?v=${encodeURIComponent(v)}` : null;
  if (src !== tvSrc) { tvSrc = src; if (src) tv.src = src; else tv.removeAttribute("src"); }
  clockAt = 0;
  paintPlayhead();
}
function syncVideo() {
  if (!tvSrc || !tv.duration) return;
  const t = Math.min(tlTime, tv.duration);
  // Between lines nothing sounds, but the video goes on.
  const playing = !!scene;
  if (playing) {
    if (tv.paused && tlTime < tv.duration) tv.play().catch(() => {});
    if (Math.abs(tv.currentTime - t) > 0.25) tv.currentTime = t;
  } else {
    if (!tv.paused) tv.pause();
    if (Math.abs(tv.currentTime - t) > 0.04) tv.currentTime = t;
  }
}
tv.addEventListener("loadedmetadata", syncVideo);
function pickVideo() { $("tv-file").value = ""; $("tv-file").click(); }
$("tv-empty").onclick = pickVideo;
// Folded or open, kept in this browser.
function foldVideo(on) {
  $("tl-video").classList.toggle("folded", on);
  $("vid-grip").hidden = on;
  localStorage.setItem("cue.vidFolded", on ? "1" : "0");
  paintTimeline();
  paintZoomBar();
}
$("tv-fold").onclick = () => foldVideo(true);
$("tv-unfold").onclick = () => foldVideo(false);
foldVideo(localStorage.getItem("cue.vidFolded") === "1");
// A video dropped anywhere on the timeline goes in the video column.
{
  const tl = $("timeline");
  const isFile = e => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  let depth = 0;
  tl.addEventListener("dragenter", e => {
    if (!isFile(e)) return;
    depth++;
    tl.classList.add("dropping");
    const video = [...e.dataTransfer.items].some(x => x.type.startsWith("video/"));
    tl.classList.toggle("dropping-video", video);
    if (video && $("tl-video").classList.contains("folded")) foldVideo(false);
  });
  tl.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; tl.classList.remove("dropping", "dropping-video"); showDropPlace(null); } });
  tl.addEventListener("dragover", e => {
    if (!isFile(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    showDropPlace(tl.classList.contains("dropping-video") ? null : e);
  });
  tl.addEventListener("drop", e => {
    if (!isFile(e)) return;
    e.preventDefault();
    depth = 0;
    tl.classList.remove("dropping", "dropping-video");
    showDropPlace(null);
    dropOnTimeline(e);
  });
}
// A file let go anywhere else is not opened in the page's place.
for (const t of ["dragover", "drop"]) addEventListener(t, e => {
  if (e.defaultPrevented || !e.dataTransfer.types.includes("Files")) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "none";
});
$("tv-swap").onclick = pickVideo;
$("tv-drop").onclick = () => { $("tl-video").classList.remove("big"); api("DELETE", "/api/video"); };
$("tv-big").onclick = () => $("tl-video").classList.add("big");
$("tv-small").onclick = () => $("tl-video").classList.remove("big");
$("tv-file").onchange = () => { const f = $("tv-file").files[0]; if (f) putVideo(f); };
async function putVideo(f) {
  // The length is read here, so the export knows it without reading the video itself.
  const seconds = await new Promise(res => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { res(v.duration); URL.revokeObjectURL(v.src); };
    v.onerror = () => res(null);
    v.src = URL.createObjectURL(f);
  });
  flash(T`「${f.name}」を配置しています…`, 0);
  const q = `name=${encodeURIComponent(f.name)}` + (seconds ? `&seconds=${seconds}` : "");
  const r = await fetch(`/api/video?${q}`, { method: "POST", body: f });
  if (!r.ok) flash(await said(r), 5000);
  else flash(T`「${f.name}」を配置しました`);
}

