// The theme chosen is put on before the page is drawn, so a dark page never shows white first.
(function () { var t = localStorage.getItem("cue.theme"); document.documentElement.dataset.theme = t === "light" || t === "dark" ? t : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; })();
// The language too. Until one is chosen in the settings: Japanese where the system is, else English.
document.documentElement.lang = localStorage.getItem("cue.lang") || (/^ja\b/.test(navigator.language) ? "ja" : "en");
