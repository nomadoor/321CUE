// The words a voice is written with (web/js/person.js): pressed, they stand in their kind's place in
// the description; pressed again, they go. Run by a test in src/persona.rs.
import assert from "node:assert";
import { readFileSync } from "node:fs";
const page = readFileSync(new URL("../web/js/person.js", import.meta.url), "utf8");
const part = page.slice(page.indexOf("const VOICE_WORDS"), page.indexOf("// ^ tools/voice_words_check.mjs"));
const read = lang => new Function("LANG", part + "; return [pressVoiceWord, voiceWordsIn];")(lang);
const [press, within] = read("ja"), [pressEn, withinEn] = read("en");
const all = (text, ...presses) => presses.reduce((t, p) => press(t, ...p.split(" ")), text);
// In any order pressed, written in the order of their weight.
assert.equal(all("", "質感 澄んだ", "高さ 高い", "性別 女性", "響き 明るい", "年齢 若い"), "若い女性、高い声、明るい響き、澄んだ声");
// One 性別, 年齢 and 高さ; any number of the others.
assert.equal(all("若い女性、高い声", "性別 男性", "高さ 低い", "年齢 子ども"), "少年、低い声");
assert.equal(all("少年", "響き 明るい", "響き 細い", "質感 ハスキー"), "少年、明るい響き、細い響き、ハスキーな声");
// Taken out again, with nothing left over.
assert.equal(all("若い女性、高い声、澄んだ声", "性別 女性", "年齢 若い", "質感 澄んだ", "高さ 高い"), "");
assert.equal(all("若い女性、高い声", "高さ 高い"), "若い女性");
assert.equal(all("若い女性、高い声", "性別 女性"), "若い声、高い声");
// What is written by hand stays.
assert.equal(all("明るく華やかな声。", "高さ 高い"), "明るく華やかな声。高い声");
assert.equal(all("明るく華やかな声。", "高さ 高い", "高さ 高い"), "明るく華やかな声。");
assert.equal(all("ねむそう", "性別 中性的", "年齢 若い"), "ねむそう、中性的な若い声");
// A 性別 inside a sentence is changed there, not written a second time.
assert.equal(all("二十代前半の女性の声。明るい。", "性別 男性"), "二十代前半の男性の声。明るい。");
assert.equal(all("二十代前半の女性の声。", "性別 中性的"), "二十代前半の中性的な声。");
assert.equal(all("二十代前半の女性の声。", "性別 女性", "高さ 高い"), "二十代前半の女性の声。高い声");
// What is written is ticked.
assert.deepEqual([...within("若い女性、高い声、澄んだ声")].filter(x => !x.endsWith(" ")), ["性別 女性", "年齢 若い", "高さ 高い", "質感 澄んだ"]);
assert.deepEqual([...within("二十代前半の女性の声。")], ["性別 女性"]);
assert.equal(all("元気な少年の声。", "性別 女性"), "元気な少女の声。");
assert.deepEqual([...within("元気な少年の声。")], ["性別 男性"]);
// The same in English.
const allEn = (text, ...presses) => presses.reduce((t, p) => pressEn(t, ...p.split(/ (.*)/)), text);
assert.equal(allEn("", "Texture Slightly strained", "Pitch Low-to-mid", "Gender Woman", "Resonance Bright", "Age Young"), "young woman, low-to-mid pitch, bright resonance, slightly strained texture");
assert.equal(allEn("young woman, high pitch", "Gender Man", "Pitch Low", "Age Child"), "boy, low pitch");
assert.equal(allEn("young woman, high pitch, clear texture", "Gender Woman", "Age Young", "Texture Clear", "Pitch High"), "");
assert.equal(allEn("", "Gender Androgynous", "Age Adult"), "androgynous adult voice");
assert.equal(allEn("A bright, lively voice.", "Pitch High"), "A bright, lively voice. high pitch");
assert.equal(allEn("A bright, lively voice.", "Pitch High", "Pitch High"), "A bright, lively voice.");
assert.equal(allEn("A woman in her twenties.", "Gender Man"), "A man in her twenties.");
assert.deepEqual([...withinEn("young woman, high pitch, clear texture")], ["Gender Woman", "Age Young", "Pitch High", "Texture Clear"]);
