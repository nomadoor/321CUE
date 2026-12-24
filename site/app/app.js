"use strict";
// ---------- the page's language ----------
// Every word the page shows is written where it is used, in Japanese, as T`…`. en.js has the same in
// English, by the Japanese, and what the server says in a list of its own (SERVER): the server knows
// nothing of the page's language. tools/words_check.mjs finds what is not there.
const WORDS = {}, SERVER = {};
// Kept in this browser, and put on the page before it is drawn (theme.js).
const LANG = document.documentElement.lang;
// {0} is what is put in; {0 line|lines} the number with its word, one or more.
const putIn = (to, v) => to.replace(/\{(\d)(?: ([^|}]*)\|([^}]*))?\}/g, (_, k, one, more) => (more === undefined ? v[k] : `${v[k]} ${String(v[k]) === "1" ? one : more}`));
function T(s, ...v) {
  const to = (WORDS[LANG] || {})[s.reduce((a, b, k) => `${a}{${k - 1}}${b}`)];
  return to === undefined ? String.raw({ raw: s }, ...v) : putIn(to, v);
}
// What the server says, whole or with something in it. What stands in 「」 is a name and stays; the
// rest may be words of the server's too, as are those after a colon.
let serverForms = null;
function told(s) {
  const words = SERVER[LANG];
  if (!words || !s) return s;
  // Its own words only: a group may be called constructor.
  if (Object.hasOwn(words, s)) return words[s];
  // More than one thing said, each on its line.
  if (s.includes("\n")) return s.split("\n").map(told).join("\n");
  serverForms ||= Object.keys(words).filter(k => k.includes("{0}")).sort((a, b) => b.length - a.length)
    .map(k => [new RegExp(`^${k.split(/\{\d\}/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([^]*?)")}$`), words[k], [...k.matchAll(/(.?)\{\d\}/g)].map(m => m[1] === "「")]);
  for (const [form, to, names] of serverForms) {
    const m = form.exec(s);
    if (m) return putIn(to, m.slice(1).map((x, k) => (names[k] ? x : told(x))));
  }
  const k = s.indexOf(": ");
  if (k >= 0) return told(s.slice(0, k)) + ": " + told(s.slice(k + 2));
  return s;
}
const said = async res => told(await res.text());
// The page as it is written (index.html), before anything is drawn on it.
function sayPage() {
  if (!WORDS[LANG]) return;
  const say = s => s.replace(/\S(?:[^]*\S)?/, x => WORDS[LANG][x] ?? x);
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) texts.currentNode.data = say(texts.currentNode.data);
  for (const name of ["aria-label", "title", "data-tip", "placeholder"]) for (const e of document.querySelectorAll(`[${name}]`)) e.setAttribute(name, say(e.getAttribute(name)));
}
// The page in English, by the Japanese it is written in (lang.js). A Japanese phrase changed is
// changed here too: `cargo test` names those that are not.
WORDS.en = {
"サイドバーを閉じる": "Close sidebar",
"サイドバーを開く": "Open sidebar",
"検索": "Search",
"検索…": "Search…",
"ペルソナ": "Personas",
"台本": "Scripts",
"新しいフォルダ": "New folder",
"新しいフォルダ{0}": "New folder {0}",
"新しい台本": "New script",
"無題": "Untitled",
"無題{0}": "Untitled {0}",
"設定": "Settings",
"テーマ": "Theme",
"ライト": "Light",
"ダーク": "Dark",
"自動": "Auto",
"手動": "Manual",
"言語": "Language",
"オン": "On",
"オフ": "Off",
"名前": "Name",
"名前を変更": "Rename",
"表示": "View",
"リッチ": "Rich",
"テキスト": "Text",
"元に戻す (Ctrl+Z)": "Undo (Ctrl+Z)",
"元に戻す": "Undo",
"やり直す (Ctrl+Y)": "Redo (Ctrl+Y)",
"やり直す": "Redo",
"これ以上は戻せません": "Nothing more to undo",
"やり直せる操作がありません": "Nothing to redo",
"複製": "Duplicate",
"削除": "Delete",
"変更": "Change",
"外す": "Remove",
"決定": "OK",
"閉じる": "Close",
"閉じる (Esc)": "Close (Esc)",
"その他": "Other",
"空": "Empty",

"生成の方法": "When to generate",
"書き出し": "Export",
"台本（テキスト）": "Script (text)",
"ドラッグで高さを変更": "Drag to change the height",
"ドラッグで幅を変更": "Drag to change the width",
"場面": "Scene",
"メモ": "Note",
"メモ（読み上げません）": "Note (not read aloud)",
"セリフ": "Line (in Japanese)",
"@ で話す人　# で場面　// でメモ": "@ speaker　# scene　// note",
"＋演技": "+ Acting",
"演技": "Acting",
"読み": "Reading",
"音": "Filler",

"タイムライン": "Timeline",
"再生": "Play",
"再生 (Space, Alt+Enter)": "Play (Space, Alt+Enter)",
"一時停止": "Pause",
"一時停止 (Space, Alt+Enter)": "Pause (Space, Alt+Enter)",
"停止": "Stop",
"停止して先頭（IN）に戻る": "Stop and go back to the start (IN)",
"くり返す": "Repeat",
"くり返し：オン": "Repeat: on",
"くり返し：オフ": "Repeat: off",
"再生音量": "Playback volume",
"再生音量、消音中。クリックで解除": "Playback volume, muted. Click to unmute",
"再生音量 {0}。クリックで消音": "Playback volume {0}. Click to mute",
"IN {0} · 今の位置に (I)": "IN {0} · Set here (I)",
"今の位置を IN にする (I)": "Set IN here (I)",
"OUT {0} · 今の位置に (O)": "OUT {0} · Set here (O)",
"今の位置を OUT にする (O)": "Set OUT here (O)",
"IN と OUT を外す": "Clear IN and OUT",
"IN と OUT は設定されていません": "IN and OUT are not set",
"位置を固定": "Pin in place",
"位置を固定 (P)": "Pin in place (P)",
"固定を解除 (P)": "Unpin (P)",
"位置を固定 · セリフを選ぶと使えます": "Pin in place · Select a line first",
"選択中のクリップを削除": "Delete the selected clips",
"選択中のクリップを削除 (Del)": "Delete the selected clips (Del)",
"削除 · クリップを選ぶと使えます": "Delete · Select a clip first",
"音量 · クリップを選ぶと使えます": "Volume · Select a clip first",
"選択中のクリップの音量 · 左右にドラッグで変更（Shift で微調整）、クリックで入力、ダブルクリックで 0dB": "Volume of the selected clips · Drag left or right to change (Shift for fine steps), click to type, double-click for 0dB",
"{0}倍": "{0}×",
"縮小": "Zoom out",
"拡大": "Zoom in",
"消音": "Mute",
"このトラックだけ再生": "Solo",
"{0}：{1}": "{0}: {1}",
"{0} 〜 {1}": "{0} – {1}",
"このトラックの音量 dB": "Volume of this track, in dB",
"新しいトラック": "New track",
"音{0}": "Sound {0}",
"前のセリフと重なっています": "Overlaps the line before",
"音声がまだないため、長さは目安です": "No audio yet, so the length is an estimate",
"前と入れ替える": "Swap with the one before",
"{0} に固定": "Pin at {0}",
"フェードイン {0}s": "Fade in {0}s",
"フェードアウト {0}s": "Fade out {0}s",
"長さ {0}s": "Length {0}s",
"音声ファイルをここにドロップ": "Drop an audio file here",
"動画をここにドロップ": "Drop a video here",
"動画を配置": "Add a video",
"動画を開く": "Open the video",
"動画を閉じる": "Close the video",
"大きく表示": "Enlarge",
"動画を大きく表示": "Enlarge the video",
"元の大きさに戻す": "Back to normal size",
"動画を元の大きさに戻す": "Back to normal size",
"「{0}」は音声として読み込めません": "“{0}” cannot be read as audio",
"「{0}」を配置しています…": "Adding “{0}”…",
"「{0}」を配置しました": "Added “{0}”",
"配置できるのは、動画か音声のファイルです": "Only video and audio files can be added",
"再生できるテイクがまだありません": "There are no takes to play yet",
"タイムラインの変更を保存できませんでした": "Could not save the change to the timeline",

"ホーム": "Home",
"最近の台本": "Recent scripts",
"台本はまだありません": "No scripts yet",
"未生成 {0}行": "{0 line|lines} to generate",
"生成済み": "Generated",
"新しいペルソナ": "New persona",
"新しいペルソナ{0}": "Persona{0}",
"新しいペルソナの名前": "Name of the new persona",
"例：あいこ": "e.g. Aiko",
"並べ替え": "Sort",
"サイドバーの順": "As in the sidebar",
"更新した日": "Date modified",
"大きいアイコン": "Large icons",
"小さいアイコン": "Small icons",
"一覧": "List",
"フォルダ {0}": "{0 folder|folders}",
"台本 {0}": "{0 script|scripts}",
"{0}人": "{0 persona|personas}",
"{0} 個": "{0 item|items}",
"{0} 個を削除": "Delete {0 item|items}",
"「{0}」": "“{0}”",
"{0}を削除しました": "Deleted {0}",
"台本には見つかりません": "Nothing found in scripts",
"フォルダを選ぶ": "Choose a folder",
"このフォルダにする": "Use this folder",
"フォルダを開く": "Open folder",

"ドラッグで並べ替え、右クリックでメニュー": "Drag to move, right-click for the menu",
"行のメニュー": "Line menu",
"行を追加": "Add a line",
"「{0}」の行を追加": "Add a line for “{0}”",
"場面を追加": "Add a scene",
"メモを追加": "Add a note",
"{0} 行を複製": "Duplicate {0 line|lines}",
"{0} 行を削除": "Delete {0 line|lines}",
"{0} 行を削除 (Del)": "Delete {0 line|lines} (Del)",
"この行全体の演技": "Acting for the whole line",
"この行全体の演技：{0} → {1}": "Acting for the whole line: {0} → {1}",
"この行全体の演技：{0}（まだ変換されていません）": "Acting for the whole line: {0} (not converted yet)",
"演技：{0} → {1}": "Acting: {0} → {1}",
"演技：{0}（まだ変換されていません）": "Acting: {0} (not converted yet)",
"音：{0} → {1}": "Filler: {0} → {1}",
"音：{0}（まだ変換されていません）": "Filler: {0} (not converted yet)",
"演技タグに変換できません": "Cannot be converted to an acting tag",
"かっこが閉じていません": "A bracket is not closed",
"ペルソナがまだありません": "There is no such persona yet",
"「{0}」のペルソナはまだありません。クリックで作成": "There is no persona “{0}” yet. Click to create it",
"声が設定されていません": "No voice is set",
"「{0}」の声が設定されていません": "“{0}” has no voice set",
"話す人": "Speaker",
"話す人を変更": "Change the speaker",
"変更する範囲": "What to change",
"この行だけ": "This line only",
"{0}の{1}行すべて": "All {1 line|lines} by {0}",
"「{0}」を新規作成": "Create “{0}”",
"{0}のページを開く": "Open {0}'s page",
"「{0}」のペルソナを作る": "Create the persona “{0}”",
"「{0}」というペルソナはありません。作成しますか？": "There is no persona “{0}”. Create it?",
"音声エンジンが動いていません（{0}）": "The speech engine is not running ({0})",
"音声エンジンが停止しています": "The speech engine has stopped",
"モデルに送る文": "Sent to the model",
"{0}の声を作る": "Make {0}'s voice",

"セリフの文字だけを選んでください": "Select only the words of the line",
"セリフの文字を選んでください": "Select words of the line",
"演技は重ねて付けられません。変更するには、付いている演技を押してください": "These words already have acting. Click that acting to change it",
"読みの付いた言葉は、全体を選んでください": "Select the whole word that has a reading",
"すでに読みが付いています": "This already has a reading",
"ここに音（笑い・ため息・あくびなど）を入れる": "Add a filler here (a laugh, a sigh, a yawn…)",
"選んだ範囲に演技を付ける（[範囲](演技)）。行をすべて選ぶと、行全体の演技になります": "Add acting to the selected words ([words](acting)). Select the entire line to set the acting for the whole line",
"選んだ文字に読みを付ける（[漢字 =よみ]）": "Add a reading to the selected words ([漢字 =よみ])",
"フィラー": "Fillers",
"セリフの演技": "Acting",
"行の演技": "Acting for the line",
"範囲の演技": "Acting for these words",
"検索をクリア": "Clear the search",
"この音を削除": "Delete this filler",
"演技を外す（文字は残ります）": "Remove the acting (the words stay)",
"この台本で使った": "Used in this script",
"「{0}」のまま入れる": "Use “{0}” as it is",
"似た言葉の検索を準備中…": "Preparing the search for similar words…",
"近いものが見つかりません": "Nothing similar found",
"読み：{0}": "Reading: {0}",
"音「{0}」を変更": "Change the filler “{0}”",
"「{0}」の演技を変更": "Change the acting of “{0}”",
"「{0}」の演技": "Acting for “{0}”",
"「{0}」の読み": "Reading of “{0}”",
"空にすると読みを外します": "Leave empty to remove the reading",
"この読みを外す": "Remove this reading",
"この読みにする": "Use this reading",
"ひらがなで": "In hiragana",
"この読みを入れる": "Add this reading",

"生成": "Generate",
"生成 {0}行": "Generate {0 line|lines}",
"自動生成": "Auto",
"生成中": "Generating",
"生成中…": "Generating…",
"生成中 {0}行": "Generating {0 line|lines}",
"生成待ち": "Waiting",
"生成できませんでした": "Could not generate",
"クリックで生成": "Click to generate",
"クリックでこの行を生成": "Click to generate this line",
"クリックで作り直す": "Click to try again",
"クリックでもう一度生成": "Click to generate again",
"行を離れると生成します": "Generated when you leave the line",
"行を離れると生成します。クリックすると、入力中の行もすぐに生成します": "Generated when you leave a line. Click to generate the line you are writing now",
"行を離れたときに生成": "Generate when you leave a line",
"「生成」を押したときに生成": "Generate when you click “Generate”",
"設定で「常に手動で生成」がオンになっています": "“Always generate manually” is on in Settings",
"音声はまだありません": "No audio yet",
"前": "old",
"{0}秒　": "{0}s  ",
"変える前の声。": "The voice from before the change. ",
"変える前の声を採用": "Use the voice from before the change",
"採用中": "In use",
"クリックで採用": "Click to use",
"テイク{0}を採用": "Use take {0}",
"採用中のテイクを残して、ほかを作り直す": "Keep the take in use and regenerate the others",
"採用中以外のテイクを作り直す": "Regenerate the takes that are not in use",

"321CUE から返事がありません": "321CUE is not responding",
"台本を保存できませんでした。自動でもう一度保存します。": "Could not save the script. 321CUE will try again automatically.",
"（{0}）": " ({0})",
"「{0}」がほかで書き換えられたため、直前の編集を保存できませんでした": "“{0}” was changed elsewhere, so your last edit could not be saved",
"台本がほかで大きく書き換えられたため、読み込み直しました。「元に戻す」で、あなたの編集に戻せます。": "The script was changed a lot elsewhere, so it was loaded again. Use Undo to go back to your edits.",
"同じ行がAIなどにも編集されていたため、あなたの編集を残しました：{0}": "The same lines were also edited elsewhere, by an AI for example. Your edits were kept: {0}",

"画像と色": "Picture and color",
"画像を追加": "Add a picture",
"この画像を削除": "Delete this picture",
"このペルソナを削除": "Delete this persona",
"「{0}」を削除しますか？\n声のファイルは保管され、台本の行もそのまま残ります。": "Delete “{0}”?\nThe voice files are kept, and the lines in your scripts stay as they are.",
"「{0}」を「{1}」に変更しました{2}{3}": "Renamed “{0}” to “{1}”{2}{3}",
"（台本{0}本の{1}行も変更）": " (and {1 line|lines} in {0 script|scripts})",
"。{0}は読み込めず、変更していません": ". Could not be read, so not changed: {0}",
"サンプルセリフを再生": "Play a sample line",
"声を再生": "Play the voice",
"声を選ぶ": "Choose a voice",
"声を作る": "Make a voice",
"声を変える": "Change the voice",
"声の作り方": "Making a voice",
"テキストから作る": "From a description",
"音声から作る": "From a recording",
"声の特徴": "What the voice is like",
"例：二十代の女性の声。やや高めで、明るく澄んだ声質。\n例：年配の男性の声。低めで、温かく、少しかすれた声質。": "e.g. The voice of a woman in her twenties. A little high, bright and clear.\ne.g. The voice of an elderly man. Low, warm and slightly raspy.",
"録音した声をまねて話します。話者1人、120秒まで": "Speaks in the voice of a recording. One speaker, up to 120 seconds",
"ファイルを選択": "Choose a file",
"最初の{0}秒だけを使用します": "Only the first {0} seconds are used",
"この音声ファイルは読み込めません": "This audio file cannot be read",
"シャッフル": "Shuffle",
"準備中": "Getting ready",
"保留": "Keep",
"候補{0}": "Voice {0}",
"{0}、{1}": "{0}, {1}",
"候補が話すセリフ": "What the voices say",
"試聴": "Listen",
"サンプルセリフ": "Sample lines",
"書いたセリフ": "Your line",
"演技を付ける": "Add acting",
"演技：{0}": "Acting: {0}",
"このセリフの演技": "Acting for this line",
"セリフを書くと、{0}の声で聴けます": "Write a line in Japanese to hear {0} say it",
"セリフを書くと、候補の声で聴けます": "Write a line in Japanese to hear the voices say it",
"ここに、{0}の声の候補が並びます": "Voices for {0} will appear here",
"{0}の声にする": "Use for {0}",
"モデルも {0} になります": "The model will change to {0} too.",
"台本の{0}行が、この声になります": "{0 line|lines} in your scripts will use this voice.",
"　": " ",
"声を作るモデル": "Model that makes the voice",
"声を作るモデル：{0}": "Model that makes the voice: {0}",
"（使用できません）": " (not available)",
"音声エンジンに未接続": "Not connected to the speech engine",
"音声エンジンに接続していないため、表示できません": "Not shown, as the speech engine is not connected",
"このモデルでは、テキストから声を作れません": "This model cannot make a voice from a description",
"このモデルでは、この声を使えませんでした（{0}）": "This voice could not be used with this model ({0})",
"調整": "Adjust",
"このモデルに調整できる項目はありません": "There is nothing to adjust for this model",
"既定に戻す": "Reset to default",
"既定（{0}）に戻す": "Reset to default ({0})",
"登場する台本": "Appears in",
"{0}行": "{0 line|lines}",
"まだどの台本でも使われていません": "Not used in any script yet",
"ふつう": "Neutral",

"種類": "Type",
"1ファイルにまとめる": "One file",
"行ごとに分ける": "A file for each line",
"すべてをまとめた1本の音声": "Everything mixed into one audio file",
"行ごとの音声と、タイムライン（音量とフェードは含まれません）": "Audio for each line, and a timeline (without volume and fades)",
"形式": "Format",
"保存先": "Location",
"内容": "Contents",
"セリフ {0}行": "{0 line|lines}",
"（音声のない{0}行は書き出されません）": " ({0} without audio left out)",
"、効果音 {0}個": ", {0 sound effect|sound effects}",
"書き出す": "Export",
"{0}。置き換えますか？": "{0}. Replace it?",
"音声のない{0}行": "{0 line|lines} without audio",
"ファイルが見つからない音{0}個": "{0 sound|sounds} whose file is missing",
"と、": " and ",
"（{0}を除く）": " (excluding {0})",
"{0}行を書き出しました{1}：{2}": "Exported {0 line|lines}{1}: {2}",

"「」を [] に": "Turn 「」 into []",
"日本語入力の「」を [] に置き換えます": "Replaces 「」 typed with a Japanese keyboard",
"演技と効果音の候補に、性的な言葉を含めます": "Includes sexual words in the lists of acting and fillers",
"自動にすると、行を離れたときに生成します": "With Auto, a line is generated when you leave it",
"テイク数": "Takes",
"1行あたりに生成する数": "How many to generate for each line",
"未採用テイクの削除": "Delete unused takes",
"採用中と、今のセリフのテイクは残ります。元には戻せません": "Takes in use and takes of the current lines are kept. This cannot be undone",
"削除できるテイクはありません": "There are no takes to delete",
"採用していないテイク {0}本（{1}）を削除しますか？\n採用中のテイクと、今のセリフのテイクは残ります。削除すると元に戻せません。": "Delete {0 unused take|unused takes} ({1})?\nTakes in use and takes of the current lines are kept. This cannot be undone.",
"テイク {0}本を削除しました（{1}）": "Deleted {0 take|takes} ({1})",
"ペルソナのページで再生するセリフです。「# グループ名」「> 演技」に続けて、次の行にセリフを書きます": "Played on the persona pages. Write “# group name” and “> acting”, then the line in Japanese below",
"サンプルセリフが1つもないため、保存していません": "Not saved, as there are no sample lines",
"サンプルセリフを既定の5組に戻しますか？": "Reset the sample lines to the 5 default groups?",
"外部サーバー": "External server",
"接続先": "Address",
"接続": "Connect",
"内蔵されていないモデルを使うときの、外部サーバーの URL。現在は Irodori-TTS-Server に対応しています": "URL of an external server, for models that are not built in. Only Irodori-TTS-Server is supported for now",
"接続中。ペルソナのモデルで選べます：{0}": "Connected. Models you can choose for a persona: {0}",
"、": ", ",
"接続できません。このサーバーのモデルを使うペルソナは、声を生成できません": "Cannot connect. Personas that use a model of this server cannot speak",
"テスト用の仮の声で動いています（起動時の指定）": "Running with a stand-in voice for testing (set at startup)",
"一覧にない演技の言葉は、準備が終わるまで使えません（{0}）": "Acting words not in the list cannot be used until this is ready ({0})",
"一覧にない演技の言葉は使えません（{0}）": "Acting words not in the list cannot be used ({0})",
"常に手動で生成": "Always generate manually",
"「生成」を押すまで生成しません。従量課金のサービス向けです": "Generates nothing until you click “Generate”. For pay-per-use services",
"使い方のガイド": "Guide",
"実際の画面で、順番に説明します": "Shows you around, step by step, on the real screen",
"台本の書き方": "Writing a script",
"321CUE の終了": "Quit 321CUE",
"タブを閉じても、321CUE は動き続けます": "321CUE keeps running after you close the tab",
"終了": "Quit",
"終了できませんでした": "Could not quit",
"保存できなかった変更があります。321CUE を終了しますか？": "Some changes could not be saved. Quit 321CUE?",
"生成中のテイクは保存されません。321CUE を終了しますか？": "Takes being generated will not be saved. Quit 321CUE?",
"バージョン": "Version",
"変更点": "What’s new",
"アップデート": "Update",
"アップデートを確認": "Check for updates",
"確認しています": "Checking…",
"最新です": "Up to date",
"{0} にアップデート": "Update to {0}",
"321CUE {0} にアップデートしますか？\nダウンロードが終わると、321CUE を開き直します。": "Update to 321CUE {0}?\n321CUE will restart when the download is done.",
"ダウンロード中": "Downloading",
"ダウンロード中 {0}%": "Downloading {0}%",
"開き直しています": "Restarting",
"321CUE を終了しました。このタブは閉じてかまいません": "321CUE has quit. You can close this tab",

"321CUEへようこそ！": "Welcome to 321CUE!",
"ガイドを終える": "End guide",
"次へ": "Next",
"再生しています。下のタイムラインには、声が話す順に並んでいます。": "Playing. The timeline below shows the voices in the order they speak.",
"まず、全部を聴いてみましょう。ここを押してください。": "First, let's listen to the whole script. Click here.",
"声を作りましょう。{0}": "Now let's make the voice.{0}",
"最初の1回だけ、約2GBをダウンロードします。": " About 2 GB is downloaded, the first time only.",
"このセリフを押して、好きな言葉に書きかえてください。": "Click this line and write something else, in Japanese. The voices speak Japanese.",
"話す人を選んでください。": "Choose who speaks.",
"話す人を変えてみましょう。名前を押してください。": "Let's change who speaks. Click the name.",
"言い方を選んでください。": "Choose how it is said.",
"セリフ全体の言い方を変えてみましょう。ここを押してください。": "Let's change how the whole line is said. Click here.",
"付きました。ほかの場所を押すと、一覧が閉じます。": "Done. Click anywhere else to close the list.",
"一部だけ変えることもできます。お手本のように、押したまま文字をなぞってください。": "You can change just a part of it, too. Drag over some of the words, as shown.",
"上に出た「演技」を押してください。": "Click “Acting” above the words.",
"入れたいものを選んでください。": "Choose what to add.",
"セリフの終わりに出る「＋」を押すと、ため息や笑いなどのフィラーを入れられます。": "Click the + at the end of the line to add a filler, such as a sigh or a laugh.",
"続きのセリフを書いてください。": "Write the next line, in Japanese.",
"行を足しましょう。セリフの終わりで Enter を押してください。": "Let's add a line. Press Enter at the end of this one.",
"{0}数字にカーソルをのせると、その声を聴けます。気に入った数字を押してください。": "{0}Rest the pointer on a number to hear that take, and click the one you like.",
"声ができました。": "The takes are ready. ",
"声を作れませんでした。": "The voice could not be made.",
"声を作れませんでした。「!」を押すと、もう一度試します。": "The voice could not be made. Press the \"!\" to try again.",
"声を作っています。": "Making the voice.",
"この行の声は、タイムラインではここにあります。左右にドラッグすると、前のセリフとの間を変えられます。": "This is the line on the timeline. Drag it left or right to change the pause before it.",
"ガイドはここまでです。できあがった音声は、「書き出し」からファイルに保存できます。新しい声を作るときは、左の「ペルソナ」を開いてください。": "That is the end of the guide. Use “Export” to save the audio to a file. To make a new voice, open “Personas” on the left.",
"ペルソナは、セリフを話す人です。1人作ってみましょう。「新しいペルソナ」を押してください。": "A persona is someone who speaks your lines. Let's make one. Click “New persona”.",
"名前を付けて、Enter を押してください。": "Type a name and press Enter.",
"声の作り方は2つあります。どんな声かを文章で書く方法と、録音した声をまねる方法（ボイスクローン）です。どちらかを選んでください。": "There are two ways to make a voice: describe it in words, or copy one from a recording (voice cloning). Choose one.",
"性別や年齢、声の高さや響きを書いて、「声を作る」を押してください。たとえば「二十代の女性の声。やや高めで、明るく澄んだ声質。」のように書きます。": "Describe the gender, age, pitch and tone, then click “Make a voice”. For example: “The voice of a woman in her twenties. A little high, bright and clear.”",
"録音を入れてください。その人の声で、どんなセリフも話せるようになります。自分の声か、使う許可のある声を使ってください。": "Add a recording. Any line can then be spoken in that voice. Use your own voice, or one you have permission to use.",
"「候補が話すセリフ」を上から順に話します。": "reads “What the voices say” from the top.",
"声を作っています。できた声は、{0}": "Making the voices. Each one {0}",
"声ができました。どの声も、{0}聴きくらべて、気に入った声を押してください。": "The voices are ready. Each one {0} Compare them and click the one you like.",
"声ができました。押すと、{0}": "The voice is ready. Click it and it {0}",
"この声でよければ、「{0}の声にする」を押してください。": "If you like this voice, click “Use for {0}”.",
"{0}の声が決まりました。あとで変えたくなったら、ここから変えられます。": "{0} has a voice now. You can change it here at any time."
};

// What the server says.
SERVER.en = {
"アップデートを確認できませんでした": "Could not check for updates",
"ダウンロードできませんでした（{0}）": "Could not download it ({0})",
"新しいバージョンがありません": "there is no newer version",
"このセリフが見つかりません": "The line was not found",
"321CUE を入れ替えられませんでした（{0}）": "Could not replace 321CUE ({0})",
"321CUE を「アプリケーション」に入れて開き直してから、アップデートしてください": "Move 321CUE to the Applications folder and reopen it, then update",
"話す速さ": "Speaking speed",
"元の声への忠実度": "Closeness to the original voice",
"演技タグへの忠実度": "Closeness to the acting tags",
"セリフへの忠実度": "Closeness to the line",
"生成のステップ数": "Generation steps",

"喜び": "Joy",
"信頼": "Trust",
"恐れ": "Fear",
"驚き": "Surprise",
"悲しみ": "Sadness",
"嫌悪": "Disgust",
"怒り": "Anger",
"期待": "Anticipation",
"感情でないもの": "Not an emotion",

"ふつう": "Neutral",
"女性": "Woman",
"男性": "Man",
"子ども": "Child",
"年配": "Elderly",
"普段の声で": "calm, matter-of-fact",
"声をひそめて": "hushed, tense",
"大声で、怒って": "furious, shouting",

"準備中": "getting ready",
"オフ": "off",
"まだ準備中です": "Still getting ready",
"言葉の一覧を準備中": "getting the list of words ready",
"モデルを読み込み中": "loading the model",
"モデルをダウンロードしています（初回のみ）　{0}%": "downloading the model (the first time only)  {0}%",
"ダウンロードできなかったため、しばらくしてからもう一度試します（{0}）": "the download failed and will be tried again in a while ({0})",
"ダウンロードしたモデルが壊れています（{0} の SHA-256 が一致しません）": "The downloaded model is damaged (the SHA-256 of {0} does not match)",
"演技の言葉を変換する準備をしています（{0}）": "Getting ready to convert acting words ({0})",
"演技の言葉を変換できません（{0}）。メニューにある言葉は使えます": "This acting word cannot be converted ({0}). The words in the menu can be used",
"演技の言葉の一覧が空です": "The list of acting words is empty",

"音声エンジンが応答しません（{0}）": "The speech engine is not responding ({0})",
"このモデルでは使えない入力です（{0}）": "This model cannot use this input ({0})",
"声を生成できませんでした（{0}）": "The voice could not be generated ({0})",
"音声エンジンがありません": "There is no speech engine",
"音声エンジンが動いていないため、声を生成できません": "The speech engine is not running, so no voice can be generated",
"音声エンジンが、このセリフの生成中に2回止まりました": "The speech engine stopped twice while generating this line",
"音声エンジンをダウンロードしています（初回のみ）": "Downloading the speech engine (the first time only)",
"音声エンジンをダウンロードしています（初回のみ）　{0}%": "Downloading the speech engine (the first time only)  {0}%",
"音声エンジンを準備しています": "Getting the speech engine ready",
"音声モデルをダウンロードしています（初回のみ）　{0}": "Downloading the voice model (the first time only)  {0}",
"音声モデルを読み込んでいます": "Loading the voice model",
"音声モデルはまだ読み込まれていません": "The voice model is not loaded yet",
"音声モデルは読み込まれていません": "The voice model is not loaded",
"{0} 読み込み済み": "{0} is loaded",
"{0} 読み込み中": "Loading {0}",
"{0} 未読み込み（最初の生成時に読み込みます）": "{0} is not loaded (it loads the first time you generate)",
"{0} に切り替えています": "Switching to {0}",
"{0} は、どの音声エンジンにもありません": "No speech engine has {0}",
"{0} は設定のモデルにありません": "{0} is not among the models in the settings",
"10分待っても応答がありません": "no response after 10 minutes",
"キャンセルされました": "canceled",
"音声エンジンをダウンロードできませんでした。インターネットの接続を確認してください（{0}）": "The speech engine could not be downloaded. Check your internet connection ({0})",
"音声モデルをダウンロードできませんでした。インターネットの接続と、ディスクの空き容量を確認してください（{0}）": "The voice model could not be downloaded. Check your internet connection and the free space on your disk ({0})",
"この OS に対応した speech.cpp はありません": "There is no speech.cpp for this system",
"ダウンロードした speech.cpp が壊れています（SHA-256 が一致しません）": "The downloaded speech.cpp is damaged (its SHA-256 does not match)",
"speech.cpp が動いていません": "speech.cpp is not running",
"speech.cpp が停止しました": "speech.cpp has stopped",
"speech.cpp を実行できません": "speech.cpp cannot be run",
"speech.cpp に {0} はありません": "speech.cpp does not have {0}",
"speech.cpp の準備が10分たっても終わりません": "speech.cpp was not ready after 10 minutes",
"speech.cpp が応答せずに終了しました（{0}）": "speech.cpp ended without a response ({0})",
"speech.cpp の応答を読み取れません: {0}": "Could not read the response from speech.cpp: {0}",
"speech.cpp が {0} を読み込めませんでした: {1}": "speech.cpp could not load {0}: {1}",
"speech.cpp のバージョンが合いません（protocol {0}）": "This version of speech.cpp is not supported (protocol {0})",
"speech.cpp の音声を読み取れません": "Could not read the audio from speech.cpp",

"外部サーバー（{0}）に接続できません": "Cannot connect to the external server ({0})",
"外部サーバーは停止しています。生成するときに起動します": "The external server is stopped. It starts when you generate",
"{0} で外部サーバーを起動しています（GPU の順番待ちの場合もあります）": "Starting the external server with {0} (it may be waiting for the GPU)",
"Irodori-TTS-Server では、起動時に指定したモデルしか使えません。設定に起動コマンドを書くと、321CUE がモデルを切り替えます": "Irodori-TTS-Server can only use the model it was started with. With a start command in the settings, 321CUE switches models for you",
"停止コマンドが終了しません: {0}": "The stop command did not finish: {0}",
"動作中の Irodori-TTS-Server は 321CUE が起動したものではなく、停止コマンドも設定にないため、{0} に切り替えられません": "Cannot switch to {0}: the running Irodori-TTS-Server was not started by 321CUE, and the settings have no stop command",
"Irodori-TTS-Server が停止しないため、{0} に切り替えられません": "Cannot switch to {0}: Irodori-TTS-Server did not stop",
"起動コマンドを実行できません: {0}": "The start command cannot be run: {0}",
"起動した Irodori-TTS-Server のモデルが {0} ではなく {1} です。起動コマンドで {checkpoint} を使っているか確認してください": "Irodori-TTS-Server started with {1}, not {0}. Check that the start command uses {checkpoint}",
"{0} のサーバーを起動できませんでした（{1}）。{2}": "The server for {0} could not be started ({1}). {2}",
"{0} の起動コマンドは終了しましたが、サーバーが応答しません。{1}": "The start command for {0} has finished, but the server is not responding. {1}",
"最後の出力: {0}（{1}）": "Last output: {0} ({1})",
"「{0}」のモデル {1} の外部サーバーが動いていないため、声を生成できません": "“{0}” uses the model {1}, and its external server is not running, so no voice can be generated",
"「{0}」のモデル {1} が見つかりません。外部サーバーのモデルの場合は、設定で接続してください": "Model {1} for “{0}” was not found. If it is on an external server, connect to it in Settings",
"「{0}」のモデル {1} は、外部サーバーに読み込まれていません（現在は {2}）。Irodori-TTS-Server では、起動時に指定したモデルしか使えません。{3} を指定して起動し直してください。設定に起動コマンドを書くと、321CUE がモデルを切り替えます": "Model {1} for “{0}” is not loaded on the external server ({2} is loaded instead). Irodori-TTS-Server can only use the model it was started with. Start it again with {3}. With a start command in the settings, 321CUE switches models for you",
"接続先は http:// か https:// で始めてください: {0}": "The address must start with http:// or https://: {0}",
"接続先に ?、#、@ は使えません: {0}": "The address cannot have ?, # or @: {0}",
"不明な音声エンジンです: {0}": "Unknown speech engine: {0}",
"always_manual には kind と on が必要です": "always_manual needs kind and on",

"フォルダを作成できません: {0}": "Could not create the folder: {0}",
"台本を作成できません: {0}": "Could not create the script: {0}",
"台本を読み込めません: {0}": "Could not read the script: {0}",
"{0} を読み込めません": "Could not read {0}",
"台本がほかで書き換えられました": "The script was changed elsewhere",
"台本が見つかりません": "Script not found",
"台本の名前がありません": "The script has no name",
"台本を複製できません": "Could not duplicate the script",
"「{0}」という台本はすでにあります": "There is already a script named “{0}”",
"移動先に「{0}」という台本がすでにあります": "There is already a script named “{0}” there",
"移動先に「{0}」という別のファイルがすでにあります": "There is already another file named “{0}” there",
"移動先に同じ名前のものがすでにあります": "There is already something with the same name there",
"同じ名前のものがすでにあります": "There is already something with the same name",
"「{0}」というフォルダはすでにあります": "There is already a folder named “{0}”",
"「{0}」はすでにあります": "“{0}” already exists",
"「{0}」が見つかりません": "“{0}” was not found",
"{0} を移動できません": "Could not move {0}",
"移動できません: {0}": "Could not move: {0}",
"名前を変更できません: {0}": "Could not rename: {0}",
"フォルダが見つかりません": "Folder not found",
"フォルダが見つかりません：{0}": "Folder not found: {0}",
"フォルダをそのフォルダ自身の中には移動できません": "A folder cannot be moved into itself",
"フォルダは {0} から始まる絶対パスで入力してください": "Enter the full path of the folder, starting with {0}",
"フォルダを開けませんでした：{0}": "Could not open the folder: {0}",
"フォルダの選択画面を開けませんでした：{0}": "Could not open the folder picker: {0}",
"フォルダの選択画面は、Windows と Mac でのみ使えます：{0}": "The folder picker works only on Windows and Mac: {0}",
"「{0}」は、ほかの場所へのリンクなので使えません": "“{0}” is a link to another location, so it cannot be used",
"ゴミ箱へ移動できません": "Could not move to the trash",
"ゴミ箱へ移動できません：{0}": "Could not move to the trash: {0}",
"元の場所が分からないので、戻せません。中身は残っています：{0}": "Could not put it back, because its original location is not known. It is still here: {0}",
"この名前は使えません": "This name cannot be used",
"この名前は使えません（/ や : などの記号は使えません）": "This name cannot be used (symbols such as / and : are not allowed)",
"この名前は使えません（空白や / などの記号は使えません）": "This name cannot be used (spaces and symbols such as / are not allowed)",
"{0} の内容を読み取れないため、設定を保存できません": "Could not save the settings, because {0} cannot be read",
"書き込めません: {0}": "Could not write: {0}",

"このテイクは、このセリフのものではありません": "This take does not belong to this line",
"テイクが見つかりません": "Take not found",
"テイクのフォルダが、ほかの場所へのリンクになっています": "The takes folder is a link to another location",
"音声エンジンが動いていないため、使われていないテイクを判別できません。接続してから、もう一度お試しください": "321CUE cannot tell which takes are unused while the speech engine is not running. Connect to it and try again",
"音声が見つかりません": "Audio not found",
"話す人がいません": "There is no speaker",
"読み上げる文がありません": "There is nothing to read aloud",
"この名前の動画は配置できません": "A video with this name cannot be added",
"この音声は配置できません": "This audio cannot be added",

"ペルソナが見つかりません": "Persona not found",
"ペルソナ「{0}」が見つかりません（{1}）": "The persona “{0}” was not found ({1})",
"ペルソナ「{0}」のファイルを読み込めません: {1}": "Could not read the file of the persona “{0}”: {1}",
"「{0}」というペルソナはありません": "There is no persona “{0}”",
"「{0}.json」の内容を読み取れません": "“{0}.json” cannot be read",
"「{0}」という名前はすでに使われています": "The name “{0}” is already taken",
"名前が長すぎるため複製できません": "The name is too long to duplicate",
"「{0}」の声が設定されていません。ペルソナのページで設定してください": "“{0}” has no voice set. Set one on the persona's page",
"「{0}」の声のファイルは、ペルソナのフォルダに置いてください": "Put the voice file of “{0}” in the personas folder",
"声のファイルが見つかりません: {0}": "Voice file not found: {0}",
"声の特徴を入力してください": "Describe the voice first",
"声の生成が終わってから変更してください": "Wait until the voices are generated, then change it",
"声の生成が終わってから追加してください": "Wait until the voices are generated, then add it",
"声の生成が終わってから削除してください": "Wait until the voices are generated, then delete it",
"4つとも保留中です。どれかの保留を解除してください": "All 4 voices are being kept. Turn off Keep on one of them first",
"候補が見つかりません": "Voice not found",
"画像が見つかりません": "Picture not found",
"使える画像は png、jpg、webp、gif です": "Pictures can be png, jpg, webp or gif",
"その色は選べません": "That color is not available",
"サンプルセリフには、グループ名と、演技とセリフが1つ以上必要です": "Sample lines need a group name and at least one line with its acting",
"サンプルセリフを読み取れません": "The sample lines cannot be read",

"書き出せるテイクがありません": "There are no takes to export",
"書き出せる音声がありません": "There is no audio to export",
"書き出し先「{0}」は、ほかの場所へのリンクです。書き出しの画面で、フォルダを選んでください": "The export folder “{0}” is a link to another location. Choose a folder in the Export window",
"1つの音声にまとめられるのは、3時間までです": "One audio file can be up to 3 hours long",
"テイクの音声形式が揃っていません（{0}Hz と {1}Hz）": "The takes have different sample rates ({0}Hz and {1}Hz)",
"重なったセリフをまとめられるのは、16bit の WAV だけです（この音声は {0}bit）": "Overlapping lines can only be mixed in 16-bit WAV (this audio is {0}-bit)",
"WAV ファイルではありません": "This is not a WAV file",
"WAV ファイルとして読み込めません": "This cannot be read as a WAV file",
"WAV ファイルに形式の情報がありません": "The WAV file has no format information",
"WAV ファイルに音声が入っていません": "The WAV file contains no audio",
"WAV ファイルの形式を読み取れません": "Could not read the format of the WAV file",
"この WAV ファイル（{0}bit）は読み込めません": "This kind of WAV file ({0}-bit) is not supported",

"321CUEを隠す": "Hide 321CUE",
"ほかを隠す": "Hide Others",
"321CUEを終了": "Quit 321CUE",
"編集": "Edit",
"取り消す": "Undo",
"やり直す": "Redo",
"カット": "Cut",
"コピー": "Copy",
"ペースト": "Paste",
"すべてを選択": "Select All",
"ウインドウ": "Window",
"しまう": "Minimize",
"閉じる": "Close",
"キャンセル": "Cancel"
};
// 321CUE: write a script, hear it as you write.
sayPage();
// Words said outside the page: the menu bar of a Mac.
if (window.ipc && /^Mac/.test(navigator.platform)) window.ipc.postMessage(JSON.stringify(SERVER[LANG] || {}));

const $ = id => document.getElementById(id);
const editor = $("editor");
// WebKit (a Mac) tells of the Enter that settles a conversion after the composition has ended, so it
// looks like a plain one. It belongs to the typing: no handler here is to see it.
addEventListener("keydown", e => { if (e.keyCode === 229 && !e.isComposing) e.stopImmediatePropagation(); }, true);
const MAC = /^Mac/.test(navigator.platform);
const MUTED = new URLSearchParams(location.search).has("mute");
const svg = (name, cls = "ic") => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;
// The same icon as a node, made once and copied: drawing hundreds (one for each clip or row) parses
// no HTML.
const icons = {};
function icon(name, cls = "ic") {
  const k = `${name} ${cls}`;
  if (!icons[k]) { const t = document.createElement("template"); t.innerHTML = svg(name, cls); icons[k] = t.content.firstChild; }
  return icons[k].cloneNode(true);
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}
// What stands in a button, written again only when it changes: made anew between a press and its end,
// it would swallow the press.
function inside(b, html) { if (b.madeFrom !== html) { b.madeFrom = html; b.innerHTML = html; } }
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// A call to the server, with its body as JSON. The answer is the caller's to look at.
// Those not answered yet are kept, and whether one was refused, for 321CUE not to end over them (`leave`).
const sending = new Set();
let refused = false;
// `ending`: the page is being left. What is sent then still arrives, if it is short enough.
let ending = false;
const request = (method, url, body) => {
  const text = body === undefined ? undefined : JSON.stringify(body);
  return fetch(url, { method, headers: { "Content-Type": "application/json" }, body: text, keepalive: ending && (text || "").length < 20000 });
};
function send(method, url, body) {
  const p = request(method, url, body);
  sending.add(p);
  p.then(r => { if (!r.ok) refused = true; }, () => { refused = true; }).finally(() => sending.delete(p));
  return p;
}
// A conversion (IME) is going on: what is written is not settled, and is not saved by itself.
let composing = false;
addEventListener("compositionstart", () => { composing = true; }, true);
addEventListener("compositionend", () => { composing = false; }, true);
// The voice software being fetched or loaded: what is done now, and how far a download has got.
function paintPrep(box, h) {
  const on = !!(h && h.preparing);
  box.hidden = !on;
  if (!on) return;
  if (!box.firstChild) box.append(el("span", "pr-text"), el("i", "pr-bar"));
  box.firstChild.textContent = h.detail;
  const pct = /(\d+)%/.exec(h.detail);
  box.lastChild.classList.toggle("some", !!pct);
  box.lastChild.style.setProperty("--pct", pct ? `${pct[1]}%` : "100%");
}
// The same, its refusal told in the notice. True when it was done.
async function api(method, url, body) {
  const res = await send(method, url, body).catch(() => null);
  if (!res || !res.ok) flash(res ? await said(res) : T`321CUE から返事がありません`);
  return !!res && res.ok;
}
async function getJson(url) { return (await fetch(url)).json(); }
const personApi = (name, what) => `/api/personas/${encodeURIComponent(name)}${what ? `/${what}` : ""}`;
const personPage = name => `#/person/${encodeURIComponent(name)}`;

// A row of buttons of which one is chosen (.seg): each says its value in data-<key>.
const yesNo = v => v ? "1" : "0";
function paintChoice(box, key, now) {
  for (const b of box.querySelectorAll("button")) b.classList.toggle("on", b.dataset[key] === now);
}
function onChoice(box, key, fn) {
  for (const b of box.querySelectorAll("button")) b.onclick = () => fn(b.dataset[key]);
}
// A folder's path to type, with the button at its right end, inside the field, that has it chosen
// in the system's own window instead (Windows and a Mac have that). What is chosen counts as typed.
function folderField(path) {
  const inp = el("input", "path-in");
  inp.value = path;
  inp.spellcheck = false;
  const pick = el("button", "tb");
  pick.append(icon("folder"));
  pick.dataset.tip = T`フォルダを選ぶ`;
  pick.setAttribute("aria-label", T`フォルダを選ぶ`);
  pick.hidden = !(state && state.can_pick);
  pick.onclick = async () => {
    pick.disabled = true;
    const r = await send("POST", "/api/pick-folder", { start: inp.value, label: T`このフォルダにする` });
    pick.disabled = false;
    if (!r.ok) { flash(await said(r), 5000); return; }
    if (r.status === 204) return;
    inp.value = await r.json();
    for (const t of ["input", "change"]) inp.dispatchEvent(new Event(t));
  };
  const field = el("div", "path-f");
  field.append(inp, pick);
  return [field, inp];
}
// The ▶ beside a name in a list of voices: heard without choosing it. No voice yet: faint.
function hearMark(cls, url) {
  const p = el("span", cls);
  p.innerHTML = svg("play");
  p.title = url ? T`サンプルセリフを再生` : T`声が設定されていません`;
  p.classList.toggle("off", !url);
  p.onclick = e => { e.stopPropagation(); if (url) toggleOrPlay(url, null); };
  return p;
}

let state = null;        // last state from the server
let version = "";        // version of the text the rows were built from, or last saved as
let baseText = null;     // that text: the rows are untouched since while they say the same
let rows = [];           // [{raw, el, dirty}]
let trailingNewline = true;
// The script is saved one change after another. A save that gets no answer, or is refused, does not
// stop those after it: it is said, and what is on the screen is sent again until it is in.
let saving = Promise.resolve();
let unsent = false, inHand = 0;
function inTurn(f) {
  inHand++;
  saving = saving.then(f).finally(() => { inHand--; }).then(() => {
    if (unsent) $("notice").hidden = true;
    unsent = false;
  }, err => {
    console.error(err);
    if (!unsent) flash(T`台本を保存できませんでした。自動でもう一度保存します。` + (err.refusal ? T`（${err.refusal}）` : ""), 0);
    unsent = true;
    setTimeout(() => { if (unsent) (view === "text" ? savePlain : save)(); }, 3000);
  });
  return saving;
}

const refusal = async res => Object.assign(new Error("not saved"), { refusal: await said(res) });
// The page closed or loaded again: what is being typed is sent first. Asked about only when that
// cannot be done.
addEventListener("beforeunload", e => {
  if (!state || !$("ended").hidden) return;
  ending = true;
  setTimeout(() => { ending = false; });
  if (document.activeElement) document.activeElement.blur();
  for (const r of rows) commitRow(r);
  if (view === "text") savePlain();
  if (unsent || (inHand && state.text.length > 18000)) e.preventDefault();
});

// ---------- dragging ----------
// One drag, from its press to its end; every drag of the page goes through this. What it does is
// told in: move(ev, dx, dy) once the hand has gone `slack` px, then at the end done(), and one of
// drop(ev) (moved), press(ev) (let go where it was) or lost() (taken away: another window, a touch
// that became a scroll). Heard by the window, so it ends whatever became of what was pressed.
// still: something of the script is in the hand. It stays under it when the timeline's view moves,
// and nothing is drawn over it meanwhile, nor until what drop() returns is done.
let holding = null;
function hold(e, { move, drop, press, lost, done, slack = 3, still = false }) {
  e.preventDefault();
  const sc = $("tl-scroll"), s0 = sc.scrollLeft, me = {}, of = e.currentTarget, kind = e.pointerId === undefined ? "mouse" : "pointer";
  let last = e, moved = false;
  if (still) holding = me;
  const tell = () => {
    const dx = last.clientX - e.clientX + (still ? sc.scrollLeft - s0 : 0), dy = last.clientY - e.clientY;
    if (!moved && Math.hypot(dx, dy) < slack) return;
    // Held by what was pressed, so the cursor stays and nothing passed over lights up.
    if (!moved && kind === "pointer") { try { of.setPointerCapture(e.pointerId); } catch { /* a pointer the page did not see start */ } }
    moved = true;
    move(last, dx, dy);
  };
  const end = async ev => {
    removeEventListener(`${kind}move`, on, true);
    removeEventListener(`${kind}up`, off, true);
    removeEventListener("pointercancel", off, true);
    if (still) sc.removeEventListener("scroll", tell);
    if (done) done();
    const then = !ev ? lost : moved ? drop : press, wait = then && then(ev);
    if (!still) return;
    if (wait) await Promise.resolve(wait).catch(() => {});
    if (holding !== me) return;
    holding = null;
    if (moved) timelineKey = "";
    paintTimeline();
  };
  const mine = ev => kind === "mouse" || ev.pointerId === e.pointerId;
  const on = ev => {
    if (!mine(ev)) return;
    // Its end was not told here.
    if (!ev.buttons) { end(null); return; }
    last = ev;
    tell();
  };
  const off = ev => { if (mine(ev) && (ev.type !== "mouseup" || ev.button === e.button)) end(ev.type === "pointercancel" ? null : ev); };
  addEventListener(`${kind}move`, on, true);
  addEventListener(`${kind}up`, off, true);
  if (kind === "pointer") addEventListener("pointercancel", off, true);
  if (still) sc.addEventListener("scroll", tell);
  if (!slack) tell();
}

// ---------- parsing (mirror of src/script.rs) ----------
const lstrip = s => s.replace(/^[ 　\t]+/, "");
// Any line that is not a heading or dialogue is a memo: words for people to read, sent to no voice.
// A line with no mark (or an old "> …" line) is read as a memo too.
function parseRaw(raw) {
  const t = lstrip(raw);
  if (t === "") return { kind: "blank", speaker: null, body: "" };
  for (const p of ["//", "／／"]) if (t.startsWith(p)) return { kind: "memo", speaker: null, body: lstrip(t.slice(p.length)) };
  for (const p of ["#", "＃"]) if (t.startsWith(p)) return { kind: "heading", speaker: null, body: lstrip(t.slice(p.length)) };
  for (const p of ["@", "＠"]) if (t.startsWith(p)) {
    const rest = t.slice(p.length);
    const m = rest.search(/[ 　\t]/);
    const end = m < 0 ? rest.length : m;
    // `@名前(演技) セリフ`: the line's own acting, right after the name with no space.
    const q = rest.slice(0, end).search(/[(（]/);
    if (q >= 0) {
      const k = closingParen(rest, q);
      if (k >= 0) return { kind: "dialogue", speaker: rest.slice(0, q), acting: unesc(rest.slice(q + 1, k)).trim() || null, body: lstrip(rest.slice(k + 1)) };
    }
    return { kind: "dialogue", speaker: rest.slice(0, end), acting: null, body: m < 0 ? "" : lstrip(rest.slice(m)) };
  }
  for (const p of [">", "＞"]) if (t.startsWith(p)) return { kind: "memo", speaker: null, body: lstrip(t.slice(p.length)) };
  return { kind: "memo", speaker: null, body: t };
}
const MARK = /^([#＃>＞@＠]|\/\/|／／)/;
function rawFrom(kind, speaker, body, acting) {
  if (MARK.test(body)) return body;            // typed a marker: the line changes kind
  switch (kind) {
    case "dialogue": return `@${speaker}${acting ? `(${escWords(acting)})` : ""} ${body}`;
    case "heading": return `# ${body}`;
    case "memo": return `// ${body}`;
    default: return body;
  }
}
const KIND_LABEL = { heading: T`場面`, memo: T`メモ`, blank: "" };
const PLACEHOLDER = {
  dialogue: T`セリフ`,
  heading: T`場面`,
  memo: T`メモ（読み上げません）`,
  blank: T`@ で話す人　# で場面　// でメモ`,
};

// A dialogue body as pieces, each knowing where it starts in the body (UTF-16 offsets). Each mark has
// its start and its end written: [words](acting) a range (a Markdown link's form), a paren standing
// alone (あくび) a point, [words =よみ] a reading. （） is the same as (). \[ \] \( \) \（ \） \\ write
// the character itself.
// {t:"text", s, o}                         s as the script has it (escapes still in)
// {t:"reading", base, y, o, len, bo, bsrc}  bo: where the base starts, bsrc: the base as written
// {t:"range", acting, o, len, to, wl, text, words}  to: where the words start, wl: their length,
//                                          text: the words as written, words: their pieces
// {t:"point", w, o, len}
const SPACE = c => c === " " || c === "　";
const OPEN = c => c === "(" || c === "（";
// Actings put together: 得意げに,早口で, with 、 and ， as the IME types them.
const splitActing = w => w.split(/[,、，]/).map(x => x.trim()).filter(Boolean);
// The group (colour) of an acting word: what the server told, else what the window knew when it
// was picked, so a word just put in has its colour at once, not grey until the server answers.
const pickedGroup = new Map();
const actingGroup = w => { const c = state && state.acting && state.acting.acting[w]; return c ? c.group : pickedGroup.get(w) || ""; };
// Known by its whole name first: an English one may have a comma in it (cheerful, animated).
const actingKnown = w => pickedGroup.has(w) || splitActing(w).every(x => pickedGroup.has(x));
const CLOSE = c => c === ")" || c === "）";
const isEsc = c => c === "[" || c === "]" || c === "\\" || OPEN(c) || CLOSE(c);
const unesc = s => s.replace(/\\([\[\]\\()（）])/g, "$1");
const escWords = w => w.replace(/[\[\]\\()（）]/g, "\\$&");
// Where the ] closing the [ at i is, minding escapes and nested brackets; -1 if never, or where more
// than `most` stand inside it (no mark is written so, and a line of nothing but [ is read in no time).
function closingAt(s, i, end = s.length, most = Infinity) {
  let d = 0;
  for (let j = i + 1; j < end; j++) {
    const c = s[j];
    if (c === "\\" && j + 1 < end && isEsc(s[j + 1])) { j++; continue; }
    if (c === "[") { if (++d > most) return -1; }
    else if (c === "]") { if (!d) return j; d--; }
  }
  return -1;
}
// Where the paren opened at i closes; -1 if never (a paren holds no other).
function closingParen(s, i, end = s.length) {
  for (let j = i + 1; j < end; j++) {
    const c = s[j];
    if (c === "\\" && j + 1 < end && isEsc(s[j + 1])) { j++; continue; }
    if (CLOSE(c)) return j;
    if (OPEN(c)) return -1;
  }
  return -1;
}
function hasBracket(s, a, b) {
  for (let j = a; j < b; j++) {
    if (s[j] === "\\" && j + 1 < b && isEsc(s[j + 1])) { j++; continue; }
    if (s[j] === "[" || s[j] === "]" || OPEN(s[j]) || CLOSE(s[j])) return true;
  }
  return false;
}
const blank = (s, a, b) => { for (let j = a; j < b; j++) if (!SPACE(s[j])) return false; return true; };
// The note of a paren: something written, holding no mark.
const noteIn = (s, a, b) => (blank(s, a, b) || hasBracket(s, a, b) ? null : unesc(s.slice(a, b)).replace(/^[ 　]+|[ 　]+$/g, ""));
// [base =よみ] inside s[a, b), or null.
function readingIn(s, a, b) {
  let sp = -1;
  for (let j = a; j < b; j++) if (SPACE(s[j])) sp = j;
  if (sp < 0 || !(s[sp + 1] === "=" || s[sp + 1] === "＝")) return null;
  if (blank(s, a, sp) || hasBracket(s, a, sp) || sp + 2 >= b || hasBracket(s, sp + 2, b)) return null;
  return { t: "reading", base: unesc(s.slice(a, sp)), y: unesc(s.slice(sp + 2, b)), bo: a, bsrc: s.slice(a, sp) };
}
// The words of a range, s[a, b): text and readings, nothing else; null if anything else is there.
function rangeWords(s, a, b) {
  if (blank(s, a, b)) return null;
  const out = [];
  let start = a, i = a;
  const flush = at => { if (at > start) out.push({ t: "text", s: s.slice(start, at), o: start }); };
  while (i < b) {
    const c = s[i];
    if (c === "\\" && i + 1 < b && isEsc(s[i + 1])) { i += 2; continue; }
    if (c === "[") {
      const j = closingAt(s, i, b, 1);
      const r = j >= 0 ? readingIn(s, i + 1, j) : null;
      if (!r) return null;
      flush(i);
      out.push({ ...r, o: i, len: j + 1 - i });
      i = start = j + 1;
      continue;
    }
    if (c === "]" || OPEN(c) || CLOSE(c)) return null;
    i++;
  }
  flush(b);
  return out;
}
// The length of a dialogue line's head as typed (`@名前(演技) `): what comes before its words. A line
// being edited holds its whole source, so its words start there; other strings start with words.
function headLen(src) {
  if (!/^[@＠]/.test(src)) return 0;
  return src.length - parseRaw(src).body.length;
}
function pieces(body) {
  // A whole line, head and all: the pieces of its words, placed where they are in it.
  if (/^[@＠]/.test(body)) { const k = headLen(body); if (k > 0) return piecesAt(body.slice(k), k); }
  const s = body, out = [];
  let start = 0, i = 0;
  const flush = at => { if (at > start) out.push({ t: "text", s: s.slice(start, at), o: start }); };
  while (i < s.length) {
    const c = s[i];
    if (c === "\\" && i + 1 < s.length && isEsc(s[i + 1])) { i += 2; continue; }
    if (c === "[") {
      const j = closingAt(s, i, s.length, 1);
      if (j >= 0) {
        if (OPEN(s[j + 1])) {
          const k = closingParen(s, j + 1);
          const words = k >= 0 ? rangeWords(s, i + 1, j) : null;
          const acting = words ? noteIn(s, j + 2, k) : null;
          if (acting) {
            flush(i);
            out.push({ t: "range", acting, o: i, len: k + 1 - i, to: i + 1, wl: j - i - 1, text: s.slice(i + 1, j), words });
            i = start = k + 1;
            continue;
          }
        }
        const r = readingIn(s, i + 1, j);
        if (r) { flush(i); out.push({ ...r, o: i, len: j + 1 - i }); i = start = j + 1; continue; }
      }
    }
    if (OPEN(c)) {
      const k = closingParen(s, i);
      const w = k >= 0 ? noteIn(s, i + 1, k) : null;
      if (w) { flush(i); out.push({ t: "point", w, o: i, len: k + 1 - i }); i = start = k + 1; continue; }
    }
    i++;
  }
  flush(s.length);
  return out;
}
// Pieces of a part of a body, placed where the part starts.
function piecesAt(s, base) {
  const shift = p => ({ ...p, o: p.o + base, ...(p.bo !== undefined ? { bo: p.bo + base } : {}), ...(p.to !== undefined ? { to: p.to + base, words: p.words.map(shift) } : {}) });
  return pieces(s).map(shift);
}
const written = p => p.t === "text" ? unesc(p.s) : p.t === "reading" ? p.base : p.t === "range" ? p.words.map(written).join("") : "";
// The words as written, without acting, points or readings.
function plainWords(body) {
  return pieces(body).map(written).join("").trim();
}

// ---------- theme ----------
// Light, dark, or as the system is ("auto", the default). Kept in this browser.
let theme = localStorage.getItem("cue.theme") || "auto";
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => theme === "dark" || (theme === "auto" && darkQuery.matches);
function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? "dark" : "light";
  // The two beside 設定: the one the page now is lit, "auto" too.
  paintChoice($("side-theme"), "theme", isDark() ? "dark" : "light");
  // In 321CUE's own window: its title bar follows.
  if (window.ipc) window.ipc.postMessage(isDark() ? "dark" : "light");
}
function setTheme(t) {
  theme = t;
  localStorage.setItem("cue.theme", theme);
  applyTheme();
  repaintForTheme();
  if (typeof paintSettings === "function") paintSettings();
}
onChoice($("side-theme"), "theme", setTheme);
applyTheme();
darkQuery.addEventListener("change", () => { applyTheme(); if (theme === "auto" && typeof paintRows === "function") repaintForTheme(); });
// A pale fill and its ink, turned for the dark page: the fill sinks toward the page, the pale
// colour becomes the ink.
function mixHex(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return "#" + x.map((v, i) => Math.round(v * (1 - t) + y[i] * t).toString(16).padStart(2, "0")).join("");
}
const forTheme = pair => isDark() ? [mixHex(pair[0], "#181818", 0.72), pair[0]] : pair;
function repaintForTheme() {
  for (const r of rows) r.painted = null;
  paintRows(true);
  for (const d of document.querySelectorAll(".pk-sw[data-g]")) d.style.background = groupDot(d.dataset.g);
  if (typeof paintPeople === "function" && !$("view-people").hidden) paintPeople();
  if (typeof paintPerson === "function" && person && !$("view-person").hidden) paintPerson(false);
  if (typeof paintTimeline === "function") paintTimeline();
}

// ---------- persona colours ----------
const COLORS = [["#E9C9A8", "#6B4A2B"], ["#B9D0E6", "#2F4A66"], ["#C9DDB8", "#3D5A2B"], ["#D9C9E8", "#4D3A66"], ["#EAD9A2", "#5E4F17"], ["#E8C0C4", "#6A2F36"], ["#BFE0DA", "#245A52"], ["#D6D6D6", "#444444"]];
// The colour chosen on the persona's page; else from the name alone, so a person keeps the colour
// when others are added or the list is sorted.
function colorIndex(name) {
  const p = persona(name);
  if (p && Number.isInteger(p.color)) return p.color;
  let k = 0;
  for (const c of name) k = (k * 31 + c.codePointAt(0)) >>> 0;
  return k % COLORS.length;
}
function colorOf(name) { return forTheme(COLORS[colorIndex(name)]); }
function persona(name) { return state && state.personas.find(p => p.name === name); }
// The first letter of a name, its own shape in the middle of what it stands in. Drawn, as a line of text
// is put by the font's heights, in whole pixels, and ニ or イ hangs below the middle.
const letterAt = new Map();   // letter -> where it begins from the middle, in em
function letterPlace(letter) {
  if (letterAt.has(letter)) return letterAt.get(letter);
  // Read from the letter drawn: Safari measures one that stands clear of the baseline, 一, down to it.
  const c = Object.assign(el("canvas"), { width: 200, height: 200 }), g = c.getContext("2d", { willReadFrequently: true });
  g.font = "500 100px " + getComputedStyle(document.body).fontFamily;
  g.fillText(letter, 50, 130);
  const d = g.getImageData(0, 0, 200, 200).data, xs = [], ys = [];
  for (let k = 0; k < 40000; k++) if (d[k * 4 + 3] > 127) { xs.push(k % 200); ys.push(k / 200 | 0); }
  const middle = v => v.reduce((m, x) => [Math.min(m[0], x), Math.max(m[1], x + 1)], [200, 0]).reduce((a, b) => (a + b) / 2);
  const at = xs.length ? [(50 - middle(xs)) / 100, (130 - middle(ys)) / 100] : [-.5, .38];
  letterAt.set(letter, at);
  return at;
}
function letterOf(name) {
  const letter = [...name][0] || "?";
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), t = document.createElementNS(s.namespaceURI, "text");
  s.setAttribute("class", "letter");
  letterPlace(letter).forEach((v, k) => { t.setAttribute("xy"[k], "50%"); t.setAttribute(["dx", "dy"][k], `${v}em`); });
  t.textContent = letter;
  s.appendChild(t);
  return s;
}
function avatar(name, cls = "av") {
  const s = el("span", cls);
  const [bg, fg] = colorOf(name);
  const p = persona(name);
  // The colour is under a picture too: where the portrait shrinks to a dot, the dot is this colour.
  s.style.background = bg;
  if (p && p.image_url) {
    const img = el("img");
    img.src = p.image_url;
    img.alt = "";
    s.appendChild(img);
  } else {
    s.style.color = fg;
    s.appendChild(letterOf(name));
  }
  return s;
}

// ---------- audio: one sound in the whole app ----------
const audio = new Audio();
audio.muted = MUTED;
let current = null;      // {url, el}
let scene = null;        // {parts, nodes, t0, at, end}: the timeline playing on one clock
let playingShown = "";   // the rows marked as sounding now
let stops = 0;           // how many times all was stopped: what waits to go on after a stop does not
function stopAll() {
  stops++;
  audio.pause();
  const v = document.getElementById("tv");
  if (v && !v.paused) v.pause();
  if (scene) {
    // The time it reached stays: the next play goes on from there.
    tlTime = sceneTime();
    for (const n of scene.nodes) { try { n.stop(); } catch {} }
    scene = null;
  }
  setPlayIcon(false);
  document.querySelectorAll(".row.playing").forEach(r => r.classList.remove("playing"));
  playingShown = "";
  current = null;
  paintSpeaking();
  paintBars();
  refreshHoverSymbols();
}
// While anything sounds, or the whole script plays through a gap between lines, the playhead and
// the bar under the take move every frame, not only at the four "timeupdate"s a second. Only those
// two are written; nothing else on the page is touched.
let ticking = false;
function tick() {
  if (scene) advance();
  const on = !!scene || (!!current && !audio.paused);
  paintSpeaking();
  // Stopped: the playhead and its figures stand where it stopped.
  if (!on) { ticking = false; paintPlayhead(); return; }
  paintBars();
  if (scene) paintPlayhead();
  requestAnimationFrame(tick);
}
function startTicking() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(tick);
}
// Takes near the view are read ahead into memory, so a press sounds at once. The oldest go
// when there are many; the one sounding stays.
const ahead = new Map();   // url -> {obj}
function readAhead(urls) {
  for (const u of urls) {
    const had = ahead.get(u);
    if (had) { ahead.delete(u); ahead.set(u, had); continue; }
    const entry = { obj: null };
    ahead.set(u, entry);
    fetch(u).then(r => (r.ok ? r.blob() : null)).then(b => {
      if (!b) { ahead.delete(u); return; }
      if (ahead.get(u) === entry) entry.obj = URL.createObjectURL(b);
    }).catch(() => ahead.delete(u));
  }
  for (const [u, e] of ahead) {
    if (ahead.size <= 160) break;
    if (e.obj && audio.src === e.obj) continue;
    if (e.obj) URL.revokeObjectURL(e.obj);
    ahead.delete(u);
  }
}
function playUrl(url, elx) {
  const a = ahead.get(url);
  audio.src = (a && a.obj) || url;
  audio.currentTime = 0;
  audio.play().catch(() => {});
  current = { url, el: elx };
  markHeard(url);
  refreshHoverSymbols();
}
// A pressed trial take of a persona sounds to its end, though the pointer leaves it.
function playToEnd(url, elx) {
  if (scene) stopAll();
  if (!(current && current.url === url && !audio.paused)) playUrl(url, elx);
  current.kept = true;
}
// Press the same thing again: pause; again: carry on.
function toggleOrPlay(url, elx) {
  if (scene) stopAll();
  if (current && current.url === url) {
    if (audio.paused) audio.play(); else audio.pause();
    current.el = elx;
    refreshHoverSymbols();
    return false;
  }
  playUrl(url, elx);
  return true;
}
// A press anywhere else stops what sounds, as Escape does. What plays (a take, a play button, a
// candidate), the volume and the timeline, which has its own transport, are left to themselves.
document.addEventListener("pointerdown", e => {
  if (!scene && !(current && !audio.paused)) return;
  if (e.button !== 0) return;
  if (e.target.closest("#timeline, .vol, button, [role=button], .cell, .cand, .tile, input, select, label")) return;
  stopAll();
}, true);
audio.addEventListener("pause", () => { refreshHoverSymbols(); paintSpeaking(); });
audio.addEventListener("play", () => { refreshHoverSymbols(); startTicking(); });
audio.addEventListener("ended", () => {
  const { then, kept } = current || {};
  current = null; paintBars(); refreshHoverSymbols(); paintSpeaking();
  if (then) then(kept);
});
// Only one bar is ever filled: the one under what sounds. The one filled before is emptied.
let barShown = null;
function paintBars() {
  const bar = current && current.el && audio.duration ? current.el.querySelector(".prog") : null;
  if (barShown && barShown !== bar) barShown.style.cssText = "";
  if (bar && bar !== barShown) bar.style.cssText = "width: 100%; will-change: transform; transform: scaleX(0)";
  barShown = bar;
  if (bar) bar.style.transform = `scaleX(${Math.min(1, audio.currentTime / audio.duration)})`;
}
// A take shows its number; under the pointer it shows what pressing will do. Size and place stay.
function refreshHoverSymbols() {
  // The take that sounds is marked (blue), whether or not it is the adopted one.
  document.querySelectorAll(".cell.ready, .cand .hear").forEach(c => c.classList.toggle("sounding", !!current && current.url === c.dataset.url && !audio.paused));
  document.querySelectorAll(".pb[data-url]").forEach(b => {
    const on = current && current.url === b.dataset.url && !audio.paused;
    b.classList.toggle("on", on);
    b.innerHTML = svg(on ? "pause" : "play");
  });
}
// A take never heard keeps a dot until it sounds once. With nothing kept yet, what is there is heard.
const HEARD = "321cue.heard";
let heard = (() => { try { const v = JSON.parse(localStorage.getItem(HEARD)); return v ? new Set(v) : null; } catch { return null; } })();
function keepHeard() { localStorage.setItem(HEARD, JSON.stringify([...heard].slice(-4000))); }
function markHeard(url) {
  if (!heard || heard.has(url)) return;
  heard.add(url);
  keepHeard();
  document.querySelectorAll(".cell.unheard").forEach(c => { if (c.dataset.url === url) c.classList.remove("unheard"); });
}
function playButton(url, title) {
  const b = el("button", "pb");
  b.innerHTML = svg("play");
  if (url) { b.dataset.url = url; b.onclick = e => { e.preventDefault(); e.stopPropagation(); toggleOrPlay(url, null); refreshHoverSymbols(); }; }
  else b.disabled = true;
  b.title = title || (url ? T`再生` : T`音声はまだありません`);
  return b;
}

// ---------- routing ----------
let cameFrom = "#/people";
function route() {
  hideEdges();
  // 設定 is a window over the page, not a page: an old link to it opens it over the script.
  if (location.hash === "#/settings") { history.replaceState(null, "", cameFrom.startsWith("#/person/") ? "#/" : cameFrom); openSettings(); }
  const m = location.hash.match(/^#\/person\/(.+)$/);
  const fm = location.hash.match(/^#\/folder\/(.*)$/);
  const view = m ? "person" : fm ? "folder" : location.hash === "#/home" ? "home" : location.hash.startsWith("#/people") ? "people" : "script";
  folderPage = fm ? decodeURIComponent(fm[1]) : null;
  hidePop();
  // The persona page shows once its data is in, so it never appears half filled and then moves.
  if (view !== "person") for (const v of ["script", "person", "home", "people", "folder"]) $(`view-${v}`).hidden = v !== view;
  document.body.classList.toggle("at-home", view === "home");
  if (view === "people") paintPeople();
  // The persona page's ← goes back where it was opened from: the script, the list, a folder.
  if (m) {
    openPerson(decodeURIComponent(m[1]));
  } else {
    personName = null;
    cameFrom = location.hash || "#/";
  }
  if (view === "home") paintHome();
  // Asked for again, as the open script may have been written on since: its date.
  if (view === "folder") { paintFolder(); loadScripts(); }
  // What changed while it was not seen (a name, takes made) is not on its text yet.
  if (view === "script") { paintMarks(); paintTimeline(); fitAllLabels(); refresh(false).catch(console.error); }
  paintSide();
}
window.addEventListener("hashchange", route);
// Over everything, the sidebar too: moved out of the page's column.
document.body.append($("view-settings"), $("view-export"));
// A window over the page (設定, 書き出し): it fades in and out; ✕, Esc or a press outside closes it.
function openModal(v) {
  v.classList.remove("closing");
  v.hidden = false;
}
function closeModal(v, after) {
  if (v.hidden || v.classList.contains("closing")) return;
  hidePop();
  v.classList.add("closing");
  // Opened again meanwhile: it stays.
  const done = () => { if (!v.classList.contains("closing")) return; v.classList.remove("closing"); v.hidden = true; if (after) after(); };
  // As long as its fade (style.css); at once without it (reduced motion).
  setTimeout(done, getComputedStyle(v).animationName === "none" ? 0 : 110);
}
function openSettings() {
  openModal($("view-settings"));
  paintSettings();
  paintSide();
}
function closeSettings() { closeModal($("view-settings"), paintSide); }
$("to-settings").onclick = e => { e.preventDefault(); $("view-settings").hidden ? openSettings() : closeSettings(); };
$("settings-close").onclick = closeSettings;
$("export-close").onclick = () => closeModal($("view-export"));
// Pressed outside the window (on the dimmed page), it closes; a menu of its own does not count.
$("view-settings").addEventListener("pointerdown", e => { if (e.target === $("view-settings")) closeSettings(); });
$("view-export").addEventListener("pointerdown", e => { if (e.target === $("view-export")) closeModal($("view-export")); });
window.addEventListener("keydown", e => {
  const v = [$("view-export"), $("view-settings")].find(x => !x.hidden);
  if (e.key !== "Escape" || !v || e.isComposing) return;
  if (floating()) return;
  e.preventDefault(); e.stopImmediatePropagation();
  v === $("view-settings") ? closeSettings() : closeModal(v);
}, true);

// ---------- sidebar ----------
function paintSide() {
  if (!state) return;
  paintScripts();
  const over = !$("view-settings").hidden;
  $("nav-people").classList.toggle("current", !over && location.hash.startsWith("#/people") || location.hash.startsWith("#/person/"));
  $("to-settings").classList.toggle("current", !$("view-settings").hidden);
  const h = state.health;
  paintNote();
}

// Scripts under the root folder, as a tree. Opening one replaces the open script on the server.
let scriptList = [];      // paths relative to the root, like "カフェ/第1話.txt"
let recentScripts = [];
let currentRel = "";
const stemOf = p => p.split("/").pop().replace(/\.txt$/, "");
const dirOf = p => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
const openDirs = new Set(JSON.parse(localStorage.getItem("cue.openDirs") || "[]"));
// A script becoming the open one opens its folders, once; after that they stay as the hand leaves them.
let dirsOpenedFor = null;
function openDirsOf(rel) {
  if (rel === dirsOpenedFor) return;
  dirsOpenedFor = rel;
  const parts = rel.split("/").slice(0, -1);
  for (let k = 1; k <= parts.length; k++) openDirs.add(parts.slice(0, k).join("/"));
  localStorage.setItem("cue.openDirs", JSON.stringify([...openDirs]));
}
async function loadScripts() {
  const r = await fetch("/api/scripts");
  if (r.ok) {
    const x = await r.json();
    scriptList = x.scripts; scriptDirs = x.dirs || []; scriptOrder = x.order || {}; scriptTimes = x.changed || {}; recentScripts = x.recent || []; currentRel = x.current || "";
    openDirsOf(currentRel);
  }
  paintSide();
  if (!$("view-home").hidden) paintHome();
  if (folderPage !== null) paintFolder();
}
// The tree is drawn again only when the scripts, the folders, their order, the open one, the open
// folders, the chosen ones or the page change, not on every save.
let scriptsKey = "";
let scriptDirs = [];      // every folder, empty ones too
let scriptTimes = {};     // when each was last changed
let scriptOrder = {};     // per folder, the names as the hand left them
// The sidebar's choice: scripts ("f:a/b.txt") and folders ("d:a/b"). Pressed alone, an item is
// the choice; with Ctrl or Shift, or by a box drawn from where there is no item, more are.
let sideSel = new Set();
let sideActive = false;   // the hand was last in the sidebar: Delete and F2 act on its choice
let folderPage = null;    // the folder shown in the main place, when one is
const baseOf = p => p.split("/").pop();
const keyOf = n => n.dataset.rel ? `f:${n.dataset.rel}` : `d:${n.dataset.dir}`;
// A folder's scripts in the order the hand left them; those it never placed after, by name.
// Numbers in a name count as numbers: 第2話 stands before 第10話.
const byName = (a, b) => a.localeCompare(b, "ja", { numeric: true });
function sortedFiles(dir, files) {
  const o = scriptOrder[dir] || [];
  const at = f => { const k = o.indexOf(baseOf(f)); return k < 0 ? 1e9 : k; };
  return [...files].sort((a, b) => at(a) - at(b) || byName(a, b));
}
// How a page of tiles is shown and ordered: kept in this browser, for each page apart.
function tilesLook(bar, box, key, sorts, paint) {
  const at = { look: localStorage.getItem(`cue.${key}.look`) || "small", sort: localStorage.getItem(`cue.${key}.sort`) || sorts[0][0] };
  const set = (what, v) => { at[what] = v; localStorage.setItem(`cue.${key}.${what}`, v); paint(); show(); };
  const show = () => { paintChoice(bar, "look", at.look); box.className = `tiles ${at.look}`; };
  const [by, ...looks] = bar.querySelectorAll("button");
  for (const b of looks) b.onclick = () => set("look", b.dataset.look);
  by.onclick = () => {
    if (floating()) { hidePop(); return; }
    showMenu(by.getBoundingClientRect(), menu => {
      for (const [v, label] of sorts) opt(menu, label, () => { hidePop(); set("sort", v); }, { tick: at.sort === v });
    }, { align: "right" });
  };
  show();
  return at;
}
// The day it was last changed, for the list.
function dayOf(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return d.toLocaleDateString(LANG, { year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric", month: "short", day: "numeric" });
}
const folderLook = tilesLook($("fp-look"), $("fp-grid"), "folder", [["side", T`サイドバーの順`], ["name", T`名前`], ["changed", T`更新した日`]], () => paintFolder());
const filesIn = dir => sortedFiles(dir, scriptList.filter(f => dirOf(f) === dir));
const dirsIn = dir => scriptDirs.filter(d => dirOf(d) === dir).sort((a, b) => byName(baseOf(a), baseOf(b)));
function saveOpenDirs() { localStorage.setItem("cue.openDirs", JSON.stringify([...openDirs])); }
// A persona asked for is the page already, though the script stays in sight until its data is in.
const onScript = () => !$("view-script").hidden && $("view-settings").hidden && personName === null;
function paintScripts() {
  const box = $("scripts");
  // A name being typed in is not drawn over, nor is what the hand holds.
  if (box.querySelector(".naming") || document.body.classList.contains("side-dragging")) return;
  const key = JSON.stringify([scriptList, scriptDirs, scriptOrder, currentRel, [...openDirs], [...sideSel], onScript(), folderPage]);
  if (key === scriptsKey) return;
  scriptsKey = key;
  box.textContent = "";
  const files = currentRel && !scriptList.includes(currentRel) ? [...scriptList, currentRel] : scriptList;
  const draw = (dir, depth) => {
    for (const full of dirsIn(dir)) {
      const open = openDirs.has(full);
      const a = el("div", "item folder" + (open ? " open" : "") + (sideSel.has(`d:${full}`) ? " sel" : "") + (folderPage === full && $("view-settings").hidden ? " current" : ""));
      a.dataset.dir = full;
      a.style.paddingLeft = `${10 + depth * 16}px`;
      a.innerHTML = `${svg("folder", "ic dir")}<span class="name"></span><span class="caret">${svg("chev")}</span>`;
      a.querySelector(".name").textContent = baseOf(full);
      box.appendChild(a);
      if (open) draw(full, depth + 1);
    }
    for (const f of sortedFiles(dir, files.filter(x => dirOf(x) === dir))) {
      const isCur = f === currentRel && onScript();
      const a = el("a", "item file" + (isCur ? " current" : "") + (sideSel.has(`f:${f}`) ? " sel" : ""));
      a.dataset.rel = f;
      a.draggable = false;
      a.style.paddingLeft = `${10 + depth * 16}px`;
      a.href = "#/";
      a.innerHTML = `${svg("file")}<span class="name"></span>`;
      a.querySelector(".name").textContent = stemOf(f);
      a.onclick = e => e.preventDefault();
      box.appendChild(a);
    }
  };
  draw("", 0);
}
function toggleDir(dir) {
  openDirs.has(dir) ? openDirs.delete(dir) : openDirs.add(dir);
  saveOpenDirs();
  paintScripts();
}
// An item pressed (and let go without moving): it becomes the choice and is opened, a script to
// be written, a folder to be seen; with Ctrl or Shift it is added to the choice, or taken off it.
function pressItem(n, e) {
  const k = keyOf(n);
  if (e.ctrlKey || e.metaKey || e.shiftKey) {
    sideSel = new Set(sideSel);
    sideSel.has(k) ? sideSel.delete(k) : sideSel.add(k);
    paintScripts();
    return;
  }
  sideSel = new Set([k]);
  if (n.dataset.rel) {
    const f = n.dataset.rel;
    if (f !== currentRel) openScript(f);
    else if ($("view-script").hidden) location.hash = "#/";
    paintScripts();
  } else {
    location.hash = `#/folder/${encodeURIComponent(n.dataset.dir)}`;
  }
}
// Where new things go: in the folder shown, else in the folder last chosen, or the last chosen
// script's folder; with nothing chosen, at the top.
function placeDir() {
  if (folderPage !== null && !$("view-folder").hidden) return folderPage;
  const k = [...sideSel].pop();
  if (!k) return "";
  const d = k.startsWith("d:") ? k.slice(2) : dirOf(k.slice(2));
  return d === "" || scriptDirs.includes(d) ? d : "";
}
// A new script in a folder ("" the top), named 無題 (無題2, …), opened at once to be written in.
function newScript(dir = "") {
  const taken = new Set(scriptList.filter(n => dirOf(n) === dir).map(stemOf));
  let name = T`無題`;
  for (let k = 2; taken.has(name); k++) name = T`無題${k}`;
  if (dir) { openDirs.add(dir); saveOpenDirs(); }
  const rel = dir ? `${dir}/${name}` : name;
  sideSel = new Set([`f:${rel}.txt`]);
  // It goes at the top of its folder, where it is seen.
  const names = [`${name}.txt`, ...filesIn(dir).map(baseOf)];
  scriptOrder = { ...scriptOrder, [dir]: names };
  api("PUT", "/api/order", { dir, names });
  openScript(rel);
}
// A copy of a script, just under it, opened: what is tried on it leaves the first as it was.
async function dupScript(rel) {
  if (rel === currentRel) { for (const row of rows) commitRow(row); if (view === "text") await savePlain(); await saving; }
  const r = await send("POST", "/api/scripts/duplicate", { name: rel });
  if (!r.ok) { flash(await said(r), 5000); return; }
  const { name } = await r.json(), dir = dirOf(rel);
  const names = filesIn(dir).map(baseOf);
  names.splice(names.indexOf(baseOf(rel)) + 1, 0, baseOf(name));
  scriptOrder = { ...scriptOrder, [dir]: names };
  await api("PUT", "/api/order", { dir, names });
  sideSel = new Set([`f:${name}`]);
  await openScript(name);
}
// A new folder: made at once as 新しいフォルダ (…2, …), its name then typed in where it stands.
async function newFolder(dir = "") {
  const taken = new Set(scriptDirs.filter(d => dirOf(d) === dir).map(baseOf));
  let name = T`新しいフォルダ`;
  for (let k = 2; taken.has(name); k++) name = T`新しいフォルダ${k}`;
  const full = dir ? `${dir}/${name}` : name;
  if (!await api("POST", "/api/folders", { name: full })) return;
  if (dir) { openDirs.add(dir); saveOpenDirs(); }
  scriptDirs = [...scriptDirs, full];
  sideSel = new Set([`d:${full}`]);
  paintScripts();
  const n = $("scripts").querySelector(`.item.folder[data-dir="${CSS.escape(full)}"]`);
  if (n) nameItem(n);
  loadScripts();
}
$("new-script").onclick = () => newScript(placeDir());
$("new-folder").onclick = () => newFolder(placeDir());
$("scripts-head").onclick = e => { if (!e.target.closest("button")) { sideSel = new Set(); location.hash = "#/folder/"; } };

// An item's name typed in where it stands (F2, the menu): Enter or leaving it keeps it, Esc not.
// The open script's title follows each letter.
function nameItem(n) {
  const nm = n.querySelector(".name");
  const isDir = !n.dataset.rel;
  const from = isDir ? n.dataset.dir : n.dataset.rel;
  const was = nm.textContent;
  const isCur = !isDir && from === currentRel;
  n.classList.add("naming");
  nm.contentEditable = "plaintext-only";
  nm.spellcheck = false;
  nm.focus();
  const r = document.createRange(); r.selectNodeContents(nm);
  getSelection().removeAllRanges(); getSelection().addRange(r);
  const live = () => { if (isCur && !$("title").isContentEditable) { $("title").textContent = nm.textContent.trim() || was; document.title = `${nm.textContent.trim() || was} — 321CUE`; } };
  let done = false;
  const end = async keep => {
    if (done) return; done = true;
    nm.removeAttribute("contenteditable");
    n.classList.remove("naming");
    const name = nm.textContent.trim();
    if (!keep || !name || name === was) { nm.textContent = was; if (isCur) { $("title").textContent = was; document.title = `${was} — 321CUE`; } return; }
    if (isCur) { for (const row of rows) commitRow(row); await saving; }
    const res = await send("POST", "/api/rename", { from, name, dir: isDir });
    if (!res.ok) { flash(await said(res)); nm.textContent = was; scriptsKey = ""; paintScripts(); return; }
    const to = (dirOf(from) ? `${dirOf(from)}/` : "") + name + (isDir ? "" : ".txt");
    if (isDir) {
      const moved = d => d === from ? to : d.startsWith(`${from}/`) ? to + d.slice(from.length) : d;
      for (const d of [...openDirs]) if (moved(d) !== d) { openDirs.delete(d); openDirs.add(moved(d)); }
      saveOpenDirs();
      if (folderPage !== null && moved(folderPage) !== folderPage) history.replaceState(null, "", `#/folder/${encodeURIComponent(moved(folderPage))}`), folderPage = moved(folderPage);
      sideSel = new Set([`d:${to}`]);
    } else sideSel = new Set([`f:${to}`]);
    await loadScripts();
    if (folderPage !== null) paintFolder();
  };
  nm.oninput = live;
  nm.onkeydown = e => {
    if (e.isComposing) return;
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); end(true); nm.blur(); }
    if (e.key === "Escape") { e.preventDefault(); end(false); nm.blur(); }
  };
  nm.onblur = () => end(true);
}

// Taken out: scripts and folders go, with their takes, to a place in the root the sidebar does not
// show; the note that says so can put them back.
async function trashSel(keys = [...sideSel]) {
  const items = keys.map(k => k.startsWith("d:") ? `${k.slice(2)}/` : k.slice(2));
  if (!items.length) return;
  if (items.some(i => i === currentRel || (i.endsWith("/") && currentRel.startsWith(i)))) { for (const row of rows) commitRow(row); await saving; }
  const r = await send("POST", "/api/trash", { items, untitled: T`無題` });
  if (!r.ok) { flash(await said(r), 5000); await loadScripts(); return; }
  const { id } = await r.json();
  sideSel = new Set();
  const what = items.length === 1 ? T`「${stemOf(items[0].replace(/\/$/, ""))}」` : T`${items.length} 個`;
  flashAct(T`${what}を削除しました`, T`元に戻す`, async () => {
    const b = await send("POST", "/api/trash/restore", { id });
    if (!b.ok) flash(await said(b), 5000);
    await loadScripts();
    if (folderPage !== null) paintFolder();
  });
  await loadScripts();
  if (folderPage !== null) paintFolder();
}
// The note at the foot, with one thing to do; it stays a little longer than a plain one.
function flashAct(msg, label, fn) {
  const n = $("notice");
  n.textContent = "";
  n.append(el("span", "", msg));
  const b = el("button", "nact", label);
  b.onclick = () => { n.hidden = true; fn(); };
  n.appendChild(b);
  n.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { n.hidden = true; }, 8000);
}

// The menu of an item (pressed with the right button), or of the empty place (the top level).
function sideMenu(e, n) {
  e.preventDefault();
  hidePop();
  if (n && !sideSel.has(keyOf(n))) { sideSel = new Set([keyOf(n)]); paintScripts(); n = $("scripts").querySelector(n.dataset.rel ? `.item[data-rel="${CSS.escape(n.dataset.rel)}"]` : `.item[data-dir="${CSS.escape(n.dataset.dir)}"]`); }
  const dir = !n ? "" : n.dataset.rel ? dirOf(n.dataset.rel) : n.dataset.dir;
  showMenu({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, menu => {
    if (n && sideSel.size === 1) opt(menu, T`名前を変更`, () => { hidePop(); nameItem(n); }, { hint: "F2" });
    if (n && n.dataset.rel && sideSel.size === 1) opt(menu, T`複製`, () => { hidePop(); dupScript(n.dataset.rel); });
    opt(menu, T`新しい台本`, () => { hidePop(); newScript(dir); });
    opt(menu, T`新しいフォルダ`, () => { hidePop(); newFolder(dir); });
    if (n) {
      sep(menu);
      opt(menu, sideSel.size > 1 ? T`${sideSel.size} 個を削除` : T`削除`, () => { hidePop(); trashSel(); }, { cls: "red", hint: MAC ? "Cmd+Delete" : "Del" });
    }
  }, { gap: 0 });
}
$("side").addEventListener("contextmenu", e => {
  if (document.body.classList.contains("narrow")) return;
  const n = e.target.closest("#scripts .item");
  if (n) { sideMenu(e, n); return; }
  if (!e.target.closest("input, .top, #results") && e.clientY >= $("scripts").getBoundingClientRect().top) sideMenu(e, null);
});
// Pressed anywhere else (not a menu of the sidebar's): the sidebar's choice is let go.
document.addEventListener("pointerdown", e => {
  sideActive = !!e.target.closest("#side");
  // Going to another page from the sidebar (設定, ペルソナ) lets it go too: it is no longer what is shown.
  const away = !!e.target.closest("#to-settings, #nav-people");
  if ((!sideActive || away) && sideSel.size && !e.target.closest(".menu, #pop, #notice")) { sideSel = new Set(); paintScripts(); }
}, true);
// The hand last in the sidebar: Delete and F2 are for its choice, even when the script just opened
// has put its caret in its first line (the hand has not gone there).
window.addEventListener("keydown", e => {
  // Written on: the hand is in the text now, and Delete is for its letters.
  // A Mac's delete key is a Backspace, which is for letters; with Cmd it is the Finder's own way to the trash.
  const del = e.key === "Delete" || (MAC && e.metaKey && e.key === "Backspace");
  if (!del && !["F2", "Escape", "Meta"].includes(e.key) && !e.target.closest("#side")) sideActive = false;
  if (!sideActive || e.target.closest("input, textarea, .naming") || e.isComposing) return;
  if (del && sideSel.size) { e.preventDefault(); e.stopImmediatePropagation(); trashSel(); }
  else if (e.key === "F2" && sideSel.size === 1) {
    e.preventDefault(); e.stopImmediatePropagation();
    const k = [...sideSel][0];
    const n = $("scripts").querySelector(k.startsWith("f:") ? `.item[data-rel="${CSS.escape(k.slice(2))}"]` : `.item[data-dir="${CSS.escape(k.slice(2))}"]`);
    if (n) nameItem(n);
  } else if (e.key === "Escape" && sideSel.size) { sideSel = new Set(); paintScripts(); }
}, true);

// The first key of a conversion is not told above.
document.addEventListener("beforeinput", e => { if (!e.target.closest("#side")) sideActive = false; }, true);

// ---------- the sidebar's items, by hand ----------
// Pressed and dragged, the chosen items (or the one pressed) are lifted out, and the others make
// room where they would go: between two scripts, that place (in that folder); over a folder, into
// it; over the 台本 heading, the top level. Dragged from where there is no item, a box chooses.
let sideMoved = false;
const sideSlot = el("div", "item slot");
// Everything in the list slides to where it now is from where it was (the room opening, closing).
function slide(change) {
  const items = [...$("scripts").children];
  const before = new Map(items.map(n => [n, n.getBoundingClientRect().top]));
  change();
  for (const n of items) {
    if (!n.isConnected || n === sideSlot || !before.has(n)) continue;
    const dy = before.get(n) - n.getBoundingClientRect().top;
    if (!dy) continue;
    n.style.transition = "none";
    n.style.transform = `translateY(${dy}px)`;
    requestAnimationFrame(() => { n.style.transition = "transform 160ms cubic-bezier(.2,.8,.2,1)"; n.style.transform = ""; });
  }
}
function clearInto() { $("side").querySelectorAll(".drop-into").forEach(n => n.classList.remove("drop-into")); }
let lastTarget = null;
function sideTarget(x, y, moving) {
  const hit = document.elementFromPoint(x, y);
  if (hit && hit.closest(".item.slot")) return lastTarget;
  const it = hit && hit.closest("#scripts .item");
  const sec = hit && hit.closest("#scripts-head");
  clearInto();
  if (it && it.dataset.dir !== undefined) {
    if (moving.some(k => k === `d:${it.dataset.dir}` || it.dataset.dir.startsWith(k.slice(2) + "/"))) return (lastTarget = null);
    // The room stays where it is: closing it would move the folder from under the hand.
    it.classList.add("drop-into");
    return (lastTarget = { dir: it.dataset.dir, before: null });
  }
  if (it && it.dataset.rel) {
    const r = it.getBoundingClientRect();
    const below = y > r.top + r.height / 2;
    const dir = dirOf(it.dataset.rel);
    const list = filesIn(dir).filter(f => !moving.includes(`f:${f}`));
    const k = list.indexOf(it.dataset.rel) + (below ? 1 : 0);
    const before = list[k] || null;
    const ref = below ? it.nextElementSibling : it;
    sideSlot.style.paddingLeft = it.style.paddingLeft;
    if (ref !== sideSlot && (below ? it.nextElementSibling : it.previousElementSibling) !== sideSlot) slide(() => $("scripts").insertBefore(sideSlot, ref));
    return (lastTarget = { dir, before });
  }
  if (sec) { sec.classList.add("drop-into"); return (lastTarget = { dir: "", before: null }); }
  return lastTarget;
}
async function sideDrop(moving, t) {
  const dir = t.dir;
  const files = moving.filter(k => k.startsWith("f:")).map(k => k.slice(2));
  const folders = moving.filter(k => k.startsWith("d:")).map(k => k.slice(2));
  const inDir = filesIn(dir).filter(f => !files.includes(f));
  const k = t.before ? inDir.indexOf(t.before) : inDir.length;
  const names = [...inDir.slice(0, k), ...files, ...inDir.slice(k)].map(baseOf);
  const away = files.filter(f => dirOf(f) !== dir);
  const awayDirs = folders.filter(d => dirOf(d) !== dir);
  // Shown where it goes at once; the server is told after.
  scriptOrder = { ...scriptOrder, [dir]: names };
  if (away.length) {
    scriptList = scriptList.map(f => away.includes(f) ? (dir ? `${dir}/${baseOf(f)}` : baseOf(f)) : f);
    if (away.includes(currentRel)) currentRel = dir ? `${dir}/${baseOf(currentRel)}` : baseOf(currentRel);
  }
  if (dir) { openDirs.add(dir); saveOpenDirs(); }
  sideSel = new Set(files.map(f => `f:${dir ? `${dir}/${baseOf(f)}` : baseOf(f)}`));
  scriptsKey = ""; paintScripts();
  if (away.length || awayDirs.length) {
    for (const r of rows) commitRow(r);
    await saving;
  }
  if (away.length) {
    const r = await send("POST", "/api/scripts/move", { items: away, to: dir });
    if (!r.ok) flash(await said(r), 5000);
  }
  for (const d of awayDirs) {
    const r = await send("POST", "/api/folders/move", { from: d, to: dir });
    if (!r.ok) flash(await said(r), 5000);
  }
  await api("PUT", "/api/order", { dir, names });
  await loadScripts();
  if (folderPage !== null) paintFolder();
}
$("side").addEventListener("pointerdown", e => {
  // On a Mac, Ctrl with a press is the right button: the menu comes.
  if (e.button !== 0 || (MAC && e.ctrlKey) || document.body.classList.contains("narrow") || document.body.classList.contains("searching")) return;
  if (e.target.closest(".naming")) return;
  const it = e.target.closest("#scripts .item");
  const sx = e.clientX, sy = e.clientY;
  sideMoved = false;
  if (it) {
    if (e.target.closest(".caret") && it.dataset.dir !== undefined) { e.preventDefault(); toggleDir(it.dataset.dir); return; }
    const k = keyOf(it);
    let moving = null, floater = null, dy0 = 0, fx = 0;
    const list = $("scripts");
    const move = ev => {
      if (!moving) {
        moving = sideSel.has(k) ? [...sideSel] : [k];
        sideMoved = true;
        document.body.classList.add("side-dragging");
        // The row itself is picked up: a copy of it, raised, goes with the hand; where it was, a room
        // of its size is left, so at the lift nothing else moves.
        const r0 = it.getBoundingClientRect();
        dy0 = sy - r0.top; fx = r0.left;
        floater = it.cloneNode(true);
        floater.classList.add("floating");
        floater.classList.remove("drop-into");
        Object.assign(floater.style, { left: `${r0.left}px`, top: `${r0.top}px`, width: `${r0.width}px` });
        if (moving.length > 1) floater.appendChild(el("span", "count", `+${moving.length - 1}`));
        document.body.appendChild(floater);
        sideSlot.style.paddingLeft = it.style.paddingLeft;
        list.insertBefore(sideSlot, it);
        it.classList.add("lifted");
        if (it.dataset.rel) {
          const dir = dirOf(it.dataset.rel), rest = filesIn(dir).filter(f => !moving.includes(`f:${f}`));
          const after = filesIn(dir).slice(filesIn(dir).indexOf(it.dataset.rel) + 1).find(f => rest.includes(f)) || null;
          lastTarget = { dir, before: after };
        } else lastTarget = null;
        // The others chosen with it (and what is in a folder taken) leave their places too.
        const under = n => moving.some(m => m.startsWith("d:") && ((n.dataset.rel && n.dataset.rel.startsWith(m.slice(2) + "/")) || (n.dataset.dir && n.dataset.dir.startsWith(m.slice(2) + "/"))));
        slide(() => { for (const n of list.querySelectorAll(".item:not(.slot)")) if (n !== it && (moving.includes(keyOf(n)) || under(n))) n.classList.add("lifted"); });
      }
      const lr = list.getBoundingClientRect();
      const top = Math.max(lr.top - 30, Math.min(lr.bottom, ev.clientY - dy0));
      floater.style.top = `${top}px`;
      sideTarget(fx + 40, top + dy0, moving);
      floater.classList.toggle("into", !!(list.querySelector(".item.drop-into") || $("scripts-head").classList.contains("drop-into")));
    };
    // Let go: the raised row settles into its room (or into the folder it is over), then the list
    // is drawn as it now is, which puts it in the same place.
    const settle = (to, into) => new Promise(res => {
      if (!to) { res(); return; }
      floater.style.transition = "top 150ms cubic-bezier(.2,.8,.2,1), opacity 150ms ease, transform 150ms ease";
      floater.style.top = `${to.top}px`;
      if (into) { floater.style.opacity = "0"; floater.style.transform = "scale(.96)"; }
      setTimeout(res, 150);
    });
    const drop = async t => {
      const into = list.querySelector(".item.drop-into") || $("scripts-head").classList.contains("drop-into") && $("scripts-head");
      await settle(into ? into.getBoundingClientRect() : sideSlot.isConnected ? sideSlot.getBoundingClientRect() : null, !!into);
      document.body.classList.remove("side-dragging");
      clearInto();
      floater.remove();
      sideSlot.remove();
      list.querySelectorAll(".lifted").forEach(n => n.classList.remove("lifted"));
      if (t) sideDrop(moving, t); else { scriptsKey = ""; paintScripts(); }
      setTimeout(() => { sideMoved = false; }, 0);
    };
    hold(e, { slack: 5, move, press: ev => pressItem(it, ev), drop: () => { drop(lastTarget); }, lost: () => { if (moving) drop(null); } });
    return;
  }
  // From where there is no item, under the 台本 heading: a box.
  if (e.target.closest(".item, button, input, a, label, .sec, #side-grip, .top")) return;
  if (sy < $("scripts").getBoundingClientRect().top) return;
  let band = null;
  const add = e.ctrlKey || e.metaKey || e.shiftKey, before = new Set(sideSel);
  const move = ev => {
    if (!band) { band = el("div", "side-band"); document.body.appendChild(band); }
    const a = Math.min(sx, ev.clientX), b = Math.max(sx, ev.clientX), tp = Math.min(sy, ev.clientY), u = Math.max(sy, ev.clientY);
    Object.assign(band.style, { left: `${a}px`, top: `${tp}px`, width: `${b - a}px`, height: `${u - tp}px` });
    const next = new Set(add ? before : []);
    for (const n of $("scripts").querySelectorAll(".item")) {
      const r = n.getBoundingClientRect();
      if (r.top < u && r.bottom > tp) next.add(keyOf(n));
      n.classList.toggle("sel", next.has(keyOf(n)));
    }
    sideSel = next;
  };
  hold(e, { slack: 4, move, done: () => {
    if (band) band.remove();
    else if (sideSel.size) sideSel = new Set();
    scriptsKey = ""; paintScripts();
  } });
});
$("scripts").addEventListener("dblclick", e => { const n = e.target.closest(".item.folder"); if (n && !e.target.closest(".caret")) toggleDir(n.dataset.dir); });

// ---------- a folder's page ----------
// A folder pressed in the sidebar: what is in it, as on the personas' page, with a place to make
// a new script or folder in it. The top level (台本) has one too.
function paintFolder() {
  if (folderPage === null) return;
  const dir = folderPage;
  $("fp-name").textContent = dir ? baseOf(dir) : T`台本`;
  $("fp-path").textContent = dir && dir.includes("/") ? dirOf(dir).replace(/\//g, " / ") : "";
  const g = $("fp-grid");
  const subs = dirsIn(dir), files = filesIn(dir);
  if (folderLook.sort === "name") files.sort(byName);
  if (folderLook.sort === "changed") files.sort((a, b) => (scriptTimes[b] || 0) - (scriptTimes[a] || 0));
  $("fp-count").textContent = [subs.length ? T`フォルダ ${subs.length}` : "", files.length ? T`台本 ${files.length}` : ""].filter(Boolean).join(" ・ ");
  const within = d => scriptList.filter(f => f.startsWith(`${d}/`)).length;
  // Not under the hand: a tile made again between a press and its end swallows the press.
  redrawn(g, [dir, subs.map(d => [d, within(d)]), files.map(f => [f, dayOf(scriptTimes[f])])], () => folderTiles(dir, subs, files, within));
}
function folderTiles(dir, subs, files, within) {
  const g = [];
  for (const d of subs) {
    const t = el("button", "tile ftile");
    t.innerHTML = `<span class="pic">${svg("folder", "ic fbig dir")}</span><span class="t-name"></span>`;
    t.querySelector(".t-name").textContent = baseOf(d);
    const n = within(d);
    t.appendChild(el("span", "t-sub", n ? T`台本 ${n}` : T`空`));
    t.onclick = () => { location.hash = `#/folder/${encodeURIComponent(d)}`; };
    g.push(t);
  }
  for (const f of files) {
    const t = el("button", "tile ftile file");
    t.innerHTML = `<span class="pic">${svg("file", "ic fbig")}</span><span class="t-name"></span>`;
    t.querySelector(".t-name").textContent = stemOf(f);
    t.appendChild(el("span", "t-when", dayOf(scriptTimes[f])));
    t.onclick = () => { if (f !== currentRel) openScript(f); else location.hash = "#/"; };
    g.push(t);
  }
  const ns = el("button", "tile ftile add");
  ns.innerHTML = `<span class="pic">${svg("file-add", "ic")}</span><span class="t-name">${T`新しい台本`}</span>`;
  ns.onclick = () => newScript(dir);
  const nf = el("button", "tile ftile add");
  nf.innerHTML = `<span class="pic">${svg("folder-add", "ic")}</span><span class="t-name">${T`新しいフォルダ`}</span>`;
  nf.onclick = () => newFolder(dir);
  return [...g, ns, nf];
}
// Another script opened in place: what is being written is saved first, the old script stays on
// the screen until the new one is in, and then everything that belonged to the old one (its
// history, its choices, its playing) is let go. The page is not loaded again, so nothing blinks.
let entering = 0;
async function openScript(name, sample = false, line = null) {
  const was = currentRel;
  // The sidebar's choice is the script opened, or nothing: Delete is never for one out of sight.
  if ([...sideSel].some(k => k !== `f:${name}` && k !== `f:${name}.txt`)) sideSel = new Set();
  if (!sample) { currentRel = name; openDirsOf(name); paintScripts(); }
  for (const r of rows) commitRow(r);
  if (view === "text") await savePlain();
  await tlQueue;
  await saving;
  // What is on the screen is not in the file yet: the script stays, and the notice says why.
  if (unsent) { currentRel = was; paintScripts(); return; }
  entering++;
  try {
    const r = await send("POST", "/api/scripts", { name, sample });
    if (!r.ok) { currentRel = was; paintScripts(); flash(await said(r)); return; }
    await enterScript(line);
  } finally { entering--; }
}
function resetScriptScope() {
  stopAll();
  hidePop(); closeSelbar(); hidePlus(); acHide();
  rowPick = null; rowbar.hidden = true; selTarget = null;
  undoStack.length = 0; redoStack.length = 0;
  tlSel = new Set(); timelineKey = ""; scriptsKey = "";
  tlTime = 0; tlHandMoved = false;
  rows = [];
}
async function enterScript(line = null, go = true) {
  entering++;
  try { await enterNow(line, go); } finally { entering--; }
}
async function enterNow(line, go) {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  // Opened by someone else while a line was being written here: it goes into its own script first.
  for (const r of rows) commitRow(r);
  if (view === "text") savePlain();
  await tlQueue;
  await saving;
  if (unsent) return;
  const s = await getJson("/api/state");
  // From here to the end nothing is waited for, so the old script and the new one never share a frame.
  resetScriptScope();
  connectEvents();
  if (go && location.hash !== "#/") history.pushState(null, "", "#/");
  if (go) route();
  refresh(true, s);
  if (view === "text") { setPlain(); paintPlain(); }
  editor.scrollTop = 0; $("tl-scroll").scrollLeft = 0; plainWrap.scrollTop = 0;
  paintPlayhead();
  loadScripts();
  if (line !== null) jumpTo(line);
  else if (view === "rich" && rows[0]) placeHead(rows[0]);
  else if (view === "text") plain.focus({ preventScroll: true });
}
// A new script starts untitled, without asking where: in the open script's folder; name it from the title.

// ---------- search: script names and lines, and personas ----------
let searchTimer = null;
$("search").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 180); });
$("search").addEventListener("keydown", e => {
  if (e.key === "Escape") { $("search").value = ""; runSearch(); $("search").blur(); }
  if (e.key === "Enter" && !e.isComposing) { const first = $("results").querySelector(".item"); if (first) first.click(); }
});
async function runSearch() {
  const q = $("search").value.trim();
  document.body.classList.toggle("searching", !!q);
  const box = $("results");
  box.textContent = "";
  if (!q) return;
  const ql = q.toLowerCase();
  const people = (state ? state.personas : []).filter(p => p.name.toLowerCase().includes(ql));
  const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
  if ($("search").value.trim() !== q) return;
  const hits = r.ok ? await r.json() : [];
  const sec = t => box.appendChild(Object.assign(el("div", "sec"), { innerHTML: `<span class="name">${esc(t)}</span>` }));
  if (people.length) {
    sec(T`ペルソナ`);
    for (const p of people) {
      const a = el("a", "item");
      a.href = personPage(p.name);
      a.appendChild(avatar(p.name));
      a.appendChild(el("span", "name", p.name));
      box.appendChild(a);
    }
  }
  sec(hits.length ? T`台本` : T`台本には見つかりません`);
  for (const h of hits) {
    const a = el("a", "item hit");
    a.href = "#/";
    a.innerHTML = svg("file");
    a.appendChild(el("span", "name", stemOf(h.path)));
    if (h.line !== null) a.appendChild(el("span", "snip", h.text.replace(/^[@＠]\S+\s*/, "")));
    a.onclick = e => {
      e.preventDefault();
      if (h.path === currentRel) { location.hash = "#/"; if (h.line !== null) jumpTo(h.line); }
      else openScript(h.path, false, h.line);
    };
    box.appendChild(a);
  }
}
function jumpTo(line) {
  const row = rows[line];
  if (!row) return;
  row.el.scrollIntoView({ block: "center" });
  placeCaret(row.el.querySelector(".text"), 1e9);
}

// ---------- sidebar folded to a narrow column of icons ----------
function setNarrow(on) {
  document.body.classList.toggle("narrow", on);
  $("fold").dataset.tip = on ? T`サイドバーを開く` : T`サイドバーを閉じる`;
  $("fold").setAttribute("aria-label", $("fold").dataset.tip);
  localStorage.setItem("cue.narrow", on ? "1" : "");
  requestAnimationFrame(() => { paintMarks(); paintTimeline(); });
}
// One button, in the same top row whether the sidebar is open or folded.
// The cat of the tab's icon, drawn once for both.
$("cat").src = document.querySelector("link[rel=icon]").href;
$("fold").onclick = () => setNarrow(!document.body.classList.contains("narrow"));
// Drag the edge to change the width; double-click for the usual width.
const SIDE_W = 200;
function setSideWidth(w) {
  w = Math.round(Math.max(160, Math.min(420, w)));
  document.body.style.setProperty("--side-w", `${w}px`);
  return w;
}
setSideWidth(Number(localStorage.getItem("cue.sideWidth")) || SIDE_W);
$("side-grip").addEventListener("mousedown", e => {
  if (e.button !== 0) return;
  const grip = $("side-grip");
  grip.classList.add("held");
  document.body.style.cursor = "col-resize";
  hold(e, {
    move: ev => { localStorage.setItem("cue.sideWidth", String(setSideWidth(ev.clientX))); },
    done: () => {
      grip.classList.remove("held");
      document.body.style.cursor = "";
      paintMarks();
      paintTimeline();
    } });
});
$("side-grip").addEventListener("dblclick", () => { setSideWidth(SIDE_W); localStorage.removeItem("cue.sideWidth"); paintMarks(); paintTimeline(); });
$("search-ico").onclick = () => { setNarrow(false); $("search").focus(); };
$("nav-scripts").onclick = () => setNarrow(false);
setNarrow(!!localStorage.getItem("cue.narrow"));
window.addEventListener("focus", loadScripts);

// A field and a ✓ beside it: what is written goes in with a press of the ✓, or with Enter.
function withOk(inp, fn, title = T`決定`) {
  const row = el("div", "okrow");
  inp.replaceWith(row);
  const ok = el("button", "okbtn");
  ok.innerHTML = svg("check");
  ok.title = title;
  ok.onmousedown = e => e.preventDefault();
  ok.onclick = () => fn();
  row.append(inp, ok);
  inp.addEventListener("keydown", e => {
    if (e.isComposing || e.key !== "Enter") return;
    e.preventDefault();
    fn();
  });
  return row;
}
// The title is renamed where it stands: the pencil beside it (or a double click) makes it editable,
// Enter or leaving it keeps the new name, Esc puts the old one back. The script's name in the
// sidebar and the tab follow each letter typed. The takes move with the script.
{
  const t = $("title");
  let old = null;
  const shown = name => {
    const cur = document.querySelector("#scripts .item.current .name");
    if (cur) cur.textContent = name;
    document.title = `${name} — 321CUE`;
  };
  const start = () => {
    if (old !== null) return;
    old = t.textContent;
    t.parentElement.classList.add("editing");
    t.contentEditable = "plaintext-only";
    t.focus();
    const r = document.createRange();
    r.selectNodeContents(t);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  };
  t.ondblclick = start;
  $("title-edit").onmousedown = e => e.preventDefault();
  $("title-edit").onclick = start;
  t.addEventListener("input", () => { if (old !== null) shown(t.textContent.trim() || old); });
  const done = async keep => {
    if (old === null) return;
    const was = old;
    old = null;
    t.removeAttribute("contenteditable");
    t.parentElement.classList.remove("editing");
    const name = t.textContent.trim();
    const back = () => { t.textContent = was; shown(was); };
    if (!keep || !name || name === was) { back(); return; }
    await saving;
    entering++;
    try {
      const r = await send("POST", "/api/scripts/rename", { name });
      if (!r.ok) { flash(await said(r)); back(); return; }
      // It keeps its place in the sidebar under the new name.
      const dir = dirOf(currentRel), o = scriptOrder[dir];
      if (o && o.includes(`${was}.txt`)) await api("PUT", "/api/order", { dir, names: o.map(n => n === `${was}.txt` ? `${name}.txt` : n) });
      await enterScript();
    } finally { entering--; }
  };
  t.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); t.blur(); }
    if (e.key === "Escape") { e.preventDefault(); done(false); t.blur(); }
  });
  t.addEventListener("blur", () => done(true));
}

// Made at once under a name to change, and opened with the name ready to be written over.
async function newPerson() {
  const taken = new Set((state ? state.personas : []).map(p => p.name));
  let name = T`新しいペルソナ${""}`;   // no space in it: a script could not have it after @
  for (let k = 2; taken.has(name); k++) name = T`新しいペルソナ${k}`;
  if (!await api("POST", "/api/personas", { name })) return;
  await refresh(false);
  nameOnOpen = name;
  location.hash = personPage(name);
}
let nameOnOpen = null;
function askNewPerson(anchor, thenUse) {
  showPop(anchor, pop => {
    pop.innerHTML = `<div class="cap">${T`新しいペルソナの名前`}</div><input placeholder="${T`例：あいこ`}">`;
    const inp = pop.querySelector("input");
    withOk(inp, async () => {
      const name = inp.value.trim();
      if (!name) return;
      if (!await api("POST", "/api/personas", { name })) return;
      hidePop();
      await refresh(false);
      if (thenUse) thenUse(name);
      else location.hash = personPage(name);
    });
    // Only now: the field is moved into its row above, and moving it lets the caret go.
    inp.focus();
  });
}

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

// ---------- editing ----------
// Characters the hand types: in a line shown rich, not the acting names, readings or points over
// and between them.
const ATOM = ".lab, .del, .yomi, .pt";
function typedNodes(t) {
  const out = [];
  const walk = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walk.nextNode())) if (!n.parentElement.closest(ATOM)) out.push(n);
  return out;
}
function caretOffset(t) {
  const s = getSelection();
  if (!s.rangeCount) return 0;
  const sel = s.getRangeAt(0);
  const before = document.createRange();
  before.setStart(t, 0);
  before.setEnd(sel.endContainer, sel.endOffset);
  let n = 0;
  for (const x of typedNodes(t)) {
    if (x === sel.endContainer) return n + sel.endOffset;
    if (before.comparePoint(x, x.length) !== 0) break;
    n += x.length;
  }
  return n;
}
function typedLength(t) { return typedNodes(t).reduce((n, x) => n + x.length, 0); }
function placeCaret(t, offset) {
  t.focus();
  let node = t, at = 0;
  for (const x of typedNodes(t)) {
    node = x; at = Math.min(offset, x.length);
    if (offset <= x.length) break;
    offset -= x.length;
  }
  const r = document.createRange();
  r.setStart(node, node === t ? 0 : at);
  // At the end of a line's head the caret goes past the room after it, where the words are typed.
  const gap = node !== t && at === node.length && node.nextSibling;
  if (gap && gap.classList && gap.classList.contains("gap")) {
    if (gap.nextSibling && gap.nextSibling.nodeType === 3) r.setStart(gap.nextSibling, 0);
    else r.setStartAfter(gap);
  }
  r.collapse(true);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
}

// What the text cell holds while editing: the words alone. Who speaks and the line's acting are in
// their own columns; a scene's or a memo's mark is drawn by the line.
function editBody(row) {
  return parseRaw(row.raw).body;
}
// A dialogue line being written shows its head (`@名前(演技) `) where the name and acting are drawn,
// a little fainter than the words.
function fitHead(row, composing) {
  const t = row.el.querySelector(".text");
  const k = t.dataset.rendered || document.activeElement !== t ? 0 : headLen(t.textContent);
  if (window.CSS && CSS.highlights) CSS.highlights.delete("cue-head");
  t.classList.toggle("nowords", !!k && k === t.textContent.length);
  let gap = t.dataset.rendered ? null : t.querySelector(":scope > .gap");
  if (!k) { if (!t.dataset.rendered) t.style.textIndent = ""; if (gap && !composing) gap.remove(); return; }
  // The head (@name and the acting) starts where the drawn name starts, and a room of no letters
  // after it brings the words to where every line's words start: nothing moves when a line is opened.
  const r0 = document.createRange();
  if (gap) { r0.setStart(t, 0); r0.setEndBefore(gap); }
  if (!gap || r0.toString().length !== k) {
    if (composing) return;
    const off = caretOffset(t), s = t.textContent;
    t.textContent = "";
    t.append(document.createTextNode(s.slice(0, k)));
    gap = el("span", "gap");
    gap.contentEditable = "false";
    t.append(gap);
    if (s.length > k) t.append(document.createTextNode(s.slice(k)));
    placeCaret(t, off);
  }
  const room = parseFloat(getComputedStyle(t).paddingLeft) - 12;
  t.style.textIndent = `${-room}px`;
  const r = rangeAt(t, 0, k);
  if (!r) return;
  gap.style.width = `${Math.max(0, room - r.getBoundingClientRect().width)}px`;
  if (window.CSS && CSS.highlights) CSS.highlights.set("cue-head", new Highlight(r));
}
// Who would speak a new line at i: the speaker of the line, else the last one above, else the first
// one below, else the first persona.
function speakerNear(i) {
  for (let k = i; k >= 0; k--) { const q = parseRaw(rows[k].raw); if (q.kind === "dialogue") return q.speaker; }
  for (let k = i + 1; k < rows.length; k++) { const q = parseRaw(rows[k].raw); if (q.kind === "dialogue") return q.speaker; }
  return state && state.personas[0] ? state.personas[0].name : null;
}
// A script as it is usually written, 名前「セリフ」 or 名前：セリフ (its acting in parens beside it), as
// lines of this one. A name no persona has is taken for one when it comes twice; one that comes once
// is, too, with 「」 in a script of them. What else such a script holds is not said by anybody: its
// other lines, 登場人物：… and SE：… are notes. A text with nobody speaking is left as it is.
const CAST = /^[ 　\t]*([^ 　\t「」『』（）()：:、。，．,.!?！？…[\]\\/／*"<>＜＞|@＠#＃]{1,20})(?:[ 　\t]*[（(]([^（）()]*)[）)])?[ 　\t]*(?:(?:[：:][ 　\t]*)?「(.*)」(?:[ 　\t]*[（(]([^（）()]*)[）)])?|[：:](?!\/\/|\\)(.+))[ 　\t]*$/;
const CUE = /^(\d+|SE|ＳＥ|BGM|ＢＧＭ|効果音|場所|場面|時間|注)$/i;
function castLines(given, known) {
  // Words in 「」 may go on over some lines.
  const lines = given.join("\n").replace(/^[^\n「」]+「[^「」]*」/gm, q => q.replace(/[ 　\t]*\n[ 　\t]*/g, "")).split("\n");
  const found = lines.map(l => CAST.exec(l));
  const times = new Map();
  for (const f of found) if (f) times.set(f[1], (times.get(f[1]) || 0) + 1);
  const sure = f => !!f && !CUE.test(f[1]) && (known(f[1]) || times.get(f[1]) > 1);
  const quoted = f => !!f && f[3] !== undefined;
  const play = found.some(f => quoted(f) && sure(f)) || (found.filter(quoted).length > 1 && lines.every((l, i) => quoted(found[i]) || !l.trim()));
  if (!play && !found.some(sure)) return given;
  return lines.map((l, i) => {
    const f = found[i];
    if (!sure(f) && !(play && quoted(f) && !CUE.test(f[1]))) return (play || f) && l.trim() && !MARK.test(lstrip(l)) ? `// ${l.trim()}` : l;
    // 「はい」「どうぞ」: two of them, not one with 」「 in it.
    let depth = 0;
    const one = quoted(f) && [...f[3]].every(c => (depth += (c === "「") - (c === "」")) >= 0);
    const acting = [f[2], f[4]].map(x => (x || "").trim()).filter(Boolean).join("、");
    return `@${f[1]}${acting ? `(${acting})` : ""} ${!quoted(f) ? f[5].trim() : one ? f[3].trim() : `「${f[3]}」`}`;
  });
}
const castByPersona = lines => castLines(lines, who => !!persona(who));
function pasteLines(row, s) {
  const text = row.el.querySelector(".text");
  if (!getSelection().isCollapsed) document.execCommand("delete");
  const body = text.textContent, off = Math.max(caretOffset(text), headLen(body));
  const lines = castByPersona(s.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n"));
  const marked = l => /^[ 　\t]*([@＠#＃>＞]|\/\/|／／)/.test(l);
  const after = body.slice(off);
  let i = rows.indexOf(row);
  // A marked line pasted where nothing is written yet takes the line's place, name and all.
  const empty = !body.slice(headLen(body), off).trim();
  if (!empty && marked(lines[0])) lines.unshift("");   // else it begins on a line of its own
  text.textContent = (empty && marked(lines[0]) ? lines[0] : body.slice(0, off) + lines[0]) + (lines.length === 1 ? after : "");
  row.dirty = true;
  row.raw = readRow(row);
  row.dirty = false;
  row.live = null;
  paintRow(i);
  let speaker = speakerNear(i);
  for (let j = 1; j < lines.length; j++) {
    const l = lines[j];
    let raw = marked(l) ? lstrip(l) : l.trim() ? (speaker ? `@${speaker} ${l}` : l) : "";
    const q = parseRaw(raw);
    if (q.kind === "dialogue") speaker = q.speaker;
    if (j === lines.length - 1) raw += after;
    const nr = makeRow(raw);
    rows.splice(i + 1, 0, nr);
    rows[i].el.after(nr.el);
    paintRow(i + 1);
    i++;
  }
  const t = openText(rows[i]);
  placeCaret(t, t.textContent.length - (lines.length > 1 ? after.length : 0));
  fitHead(rows[i]);
  save();
}
// The caret at the head of the line's words (after the name and acting of a dialogue line).
function placeHead(row) {
  const t = openText(row);
  placeCaret(t, headLen(t.textContent));
  return t;
}
// The line turned to its source, to be typed in.
function openText(row) {
  const t = row.el.querySelector(".text");
  if (edgeOf && t.contains(edgeOf)) { edgeHover = null; hideEdges(); }
  if (t.dataset.rendered) {
    delete t.dataset.rendered;
    t.classList.remove("ph");
    t.textContent = editBody(row);
  }
  return t;
}

// ---------- the rich line: drawn from its words, with a caret of its own ----------
// A dialogue line in the rich view is not edited by the browser. Its words as the script has them
// are kept here (row.live while it is being typed in, else its line), and the line is drawn from them
// after every key. The caret is a place in them. Between every two letters there is a mark of no
// width (i.a) standing for a place: the caret is drawn on one, a press finds the nearest one, ← →
// go to the one before or after. An acting's name sits over its words and takes no room in the
// line, so nothing moves sideways when one is put in or taken off.
const textOf = row => row.el.querySelector(".text");
const bodyOf = row => (row.live != null ? row.live : editBody(row));
function setBody(row, body) { row.live = body; row.dirty = true; }
// The caret of its own a drawn line used to have is not used: the line being edited is its source.
// The line's words as the script has them, whatever the line shows now.
function srcBody(row) {
  const text = textOf(row);
  return text.dataset.rendered ? editBody(row) : text.textContent;
}

// ---- drawing ----
function anchor(k) {
  const a = document.createElement("i");
  a.className = "a";
  a.dataset.i = k;
  return a;
}
// The letters of body[from, to), each after a place to stand. An escape is one letter.
function drawWords(parent, body, from, to) {
  for (let k = from; k < to;) {
    const n = (body[k] === "\\" && k + 1 < to && isEsc(body[k + 1])) || body.codePointAt(k) > 0xffff ? 2 : 1;
    parent.appendChild(anchor(k));
    const c = el("span", "c", n === 2 && body[k] === "\\" ? body[k + 1] : body.slice(k, k + n));
    c.dataset.k = k;
    parent.appendChild(c);
    k += n;
  }
}
// Its characters, and the reading faint after them. The reading is not typed in: pressed, it is asked for.
function drawReading(parent, body, p) {
  const rb = el("span", "rb");
  rb.dataset.o = p.o;
  rb.dataset.len = p.len;
  rb.dataset.y = p.y;
  const base = el("span", "rbb");
  drawWords(base, body, p.bo, p.bo + p.bsrc.length);
  base.appendChild(anchor(p.bo + p.bsrc.length));
  rb.append(base, el("span", "yomi", `《${p.y}》`));
  parent.appendChild(rb);
}
function drawMarks(parent, body, ps) {
  const conv = (state && state.acting) || { acting: {}, sound: {} };
  for (const p of ps) {
    if (p.t === "text") { drawWords(parent, body, p.o, p.o + p.s.length); continue; }
    parent.appendChild(anchor(p.o));
    if (p.t === "reading") { drawReading(parent, body, p); continue; }
    if (p.t === "point") {
      const c = conv.sound[p.w];
      // The sound drawn with the very letters the script has, at their size: going into the line to
      // type turns it to its source, and only its colour may change then, not its shape.
      const s = el("span", "pt" + (c ? "" : " err"), body.slice(p.o, p.o + p.len) || `（${p.w}）`);
      s.title = c ? T`音：${p.w} → ${c.tag}` : T`音：${p.w}（まだ変換されていません）`;
      s.dataset.o = p.o;
      s.dataset.len = p.len;
      s.dataset.w = p.w;
      parent.appendChild(s);
      continue;
    }
    // Not told yet but put in from the window: its colour already, not grey or orange meanwhile.
    const c = conv.acting[p.acting] || (actingKnown(p.acting) ? { group: actingGroup(p.acting) || actingGroup(splitActing(p.acting)[0]), tag: "…" } : null);
    const g = el("span", "rg");
    if (c) g.style.background = groupColor(c.group)[0];
    g.dataset.o = p.o;
    g.dataset.to = p.to;
    g.dataset.acting = p.acting;
    g.title = c ? T`演技：${p.acting} → ${c.tag}` : T`演技：${p.acting}（まだ変換されていません）`;
    // Taken off from the window its name opens (the × there), not from a mark of its own.
    const lab = el("span", "lab" + (c ? "" : " err"));
    fillRangeLabel(lab, p.acting);
    g.append(lab);
    for (const q of p.words) {
      if (q.t === "reading") { g.appendChild(anchor(q.o)); drawReading(g, body, q); }
      else drawWords(g, body, q.o, q.o + q.s.length);
    }
    g.appendChild(anchor(p.to + p.wl));
    parent.appendChild(g);
  }
}
// A range's name over its words, as written.
function fillRangeLabel(lab, acting) {
  lab.textContent = acting;
}
// The whole line. A range being made is drawn as a range whose name is still empty (or is what is
// being typed in its window).
function drawLine(text, body) {
  text.textContent = "";
  text.dataset.rendered = "1";
  text.style.textIndent = "";
  text.classList.remove("nowords");
  text.classList.toggle("ph", !body.slice(headLen(body)));
  drawHead(text, body);
  drawMarks(text, body, pieces(body));
  text.appendChild(anchor(body.length));
}
// A dialogue line's head as it is shown, in the line itself: the portrait and name of who speaks,
// then the line's acting in （ ）. Pressed, the name opens the window of who speaks and the acting
// its window, as a link would. A line of the same person as the line above shows only its acting.
function drawHead(text, src) {
  if (!/^[@＠]/.test(src)) return;
  const p = parseRaw(src);
  if (p.kind !== "dialogue") return;
  const hd = el("span", "hd");
  const nm = el("span", "nm");
  nm.append(avatar(p.speaker), el("span", "nmt", p.speaker));
  const unknown = !!state && !persona(p.speaker);
  nm.classList.toggle("unknown", unknown);
  nm.classList.toggle("missing", !unknown && personaMissing(p.speaker));
  nm.title = unknown ? T`「${p.speaker}」のペルソナはまだありません。クリックで作成` : personaMissing(p.speaker) ? T`「${p.speaker}」の声が設定されていません` : T`話す人を変更`;
  hd.appendChild(nm);
  if (p.acting) {
    const c = state && state.acting && state.acting.acting[p.acting];
    const la = el("span", "la" + (c ? "" : " err"), p.acting);
    la.title = c ? T`この行全体の演技：${p.acting} → ${c.tag}` : T`この行全体の演技：${p.acting}（まだ変換されていません）`;
    hd.appendChild(la);
  } else hd.appendChild(el("span", "la none"));
  text.appendChild(hd);
}
// A line as it is shown: acting over its words, sounds as small tags, readings over their letters.
function drawRich(row, fits) {
  const text = textOf(row);
  drawLine(text, bodyOf(row));
  if (fits) fits.push(text); else fitLabels(text);
}

// The place nearest a point. A press on a range's words stays in the range; one beside it, outside.
function hitAt(text, x, y, target) {
  let scope = target && target.closest ? target.closest(".rg, .rb") : null;
  if (scope && !text.contains(scope)) scope = null;
  let best = null;
  for (const a of text.querySelectorAll("i.a[data-i]")) {
    const r = a.getBoundingClientRect();
    const dy = y < r.top - 4 ? r.top - 4 - y : y > r.bottom + 4 ? y - r.bottom - 4 : 0;
    const home = scope ? scope.contains(a) : a.parentElement === text;
    const s = dy * 4 + Math.abs(x - r.left) + (home ? 0 : 0.5);
    if (!best || s < best.s) best = { s, i: +a.dataset.i };
  }
  return best ? best.i : 0;
}

// ---- brackets ----
// [ opens a range where the caret is; what is typed goes into it. ] after its words moves the keyboard
// to its name (the acting window, the name shown over the words as it is typed); ] with no words asks
// for a sound instead. A full-width ［, and 「 (what the [ key gives on a
// Japanese keyboard; it can be turned off in the settings) are the same as [. With letters chosen, [
// puts them in a range and asks its name at once.
let kagiAsBracket = localStorage.getItem("cue.kagi") !== "0";
const isOpenKey = ch => ch === "[" || ch === "［" || (ch === "「" && kagiAsBracket);
const isCloseKey = ch => ch === "]" || ch === "］" || (ch === "」" && kagiAsBracket);


// Acting labels sit over the start of their range, never left of the line. When two on the same line
// would touch, the first is cut short with "…". Nothing moves, nothing overlaps.
function fitLabels(text) { fitLabelsAll([text]); }
// Many lines at once: every label is let go first, then all are measured, then all are placed, so
// the page is laid out once for all of them and not once for each line.
function fitLabelsAll(texts) {
  const lines = texts.map(t => [t, [...t.querySelectorAll(".rg > .lab")]]).filter(x => x[1].length);
  if (!lines.length) return;
  for (const [, labs] of lines) for (const l of labs) { l.style.maxWidth = ""; l.style.left = ""; }
  // A line not on the screen (another view is open) has no boxes: it is fitted when it shows.
  const plans = lines.map(([text, labs]) => {
    const edge = text.getBoundingClientRect().left;
    return { edge, at: labs.map(l => {
      const box = l.parentElement.getClientRects()[0];
      const w = l.getBoundingClientRect().width;
      return box && { l, box, w, x: Math.max(edge, box.left), max: "" };
    }).filter(Boolean) };
  });
  for (const { edge, at } of plans) {
    for (let k = 0; k < at.length - 1; k++) {
      const a = at[k], b = at.slice(k + 1).find(r => Math.abs(r.box.top - a.box.top) < 4);
      if (!b || a.x + a.w + 6 <= b.x) continue;
      a.x = Math.max(edge, a.box.left);
      const room = b.x - a.x - 6;
      if (a.w > room) { a.max = `${Math.max(14, room)}px`; a.w = room; }
    }
  }
  for (const { at } of plans) for (const a of at) {
    a.l.style.maxWidth = a.max;
    a.l.style.left = `${a.x - a.box.left}px`;
    const del = a.l.nextElementSibling;
    if (del && del.classList.contains("del")) del.style.left = `${a.x - a.box.left + a.w + 2}px`;
  }
}
function fitAllLabels() {
  fitLabelsAll(rows.map(r => r.el.querySelector(".text")).filter(t => t.dataset.rendered));
}


// A mark typed at the head of a line (# for a scene, // for a memo) makes it that line at once: the
// left shows SCENE or メモ while the words are still being typed, and the mark itself is drawn by
// the line, as everywhere else. @ opens the window of who speaks.
function liveKind(row) {
  const text = row.el.querySelector(".text");
  if (text.dataset.rendered) return false;
  const p = parseRaw(row.raw);
  const body = text.textContent;
  // @ at the head: who speaks is chosen at once, in the window by the name on the left.
  if (/^[@＠]/.test(body) && caretOffset(text) === 1) {
    text.textContent = body.slice(1);
    placeCaret(text, 0);
    row.dirty = true;
    const i = rows.indexOf(row);
    pickKind(i);
    const inp = $("pop").querySelector("input");
    if (inp) inp.focus();
    return true;
  }
  // @ at the head of a dialogue line's words: who says this line is chosen, as by pressing the name.
  const h0 = headLen(body);
  if (p.kind === "dialogue" && h0 > 0 && /^[@＠]/.test(body.slice(h0)) && caretOffset(text) === h0 + 1) {
    text.textContent = body.slice(0, h0) + body.slice(h0 + 1);
    placeCaret(text, h0);
    row.dirty = true;
    pickKind(rows.indexOf(row));
    const inp = $("pop").querySelector("input");
    if (inp) inp.focus();
    return true;
  }
  // The space usually typed after the mark is the mark's, not the words'.
  if (row.before != null && /^[ 　]/.test(body) && caretOffset(text) === 1) {
    text.textContent = body.slice(1);
    placeCaret(text, 0);
    return true;
  }
  // On a dialogue line the mark is looked for at the head of its words: the name goes with it.
  const h = headLen(body);
  const m = /^([#＃]|\/\/|／／)[ 　]?/.exec(body.slice(h));
  if (!m) return false;
  const kind = /[#＃]/.test(m[1]) ? "heading" : "memo";
  if (p.kind === kind) return false;
  const at = caretOffset(text) - h;
  if (at < m[1].length) return false;
  row.before = row.raw;
  const rest = body.slice(h + m[0].length);
  row.raw = kind === "heading" ? `# ${rest}` : `// ${rest}`;
  text.textContent = rest;
  row.dirty = true;
  paintRow(rows.indexOf(row));
  placeCaret(text, Math.max(0, at - m[0].length));
  idleCommit(row);
  return true;
}
function readRow(row) {
  if (!row.dirty) return row.raw;
  // Words set by hand while the line is shown drawn (a range's end dragged) are kept apart: the
  // drawn line holds names and marks that are not words.
  const body = row.live != null ? row.live : row.el.querySelector(".text").textContent;
  const p = parseRaw(row.raw);
  return p.kind === "blank" ? body : rawFrom(p.kind, p.speaker, body, p.acting);
}

function commitRow(row) {
  if (!row.dirty) return;
  // A range still being made is not written until it is made or given up.
  row.raw = readRow(row);
  row.live = null;
  row.dirty = false;
  const i = rows.indexOf(row);
  if (i >= 0) paintRow(i);
  save();
}

// Keys in a line the browser edits: text mode, and the lines that are not dialogue.
function onKey(e, row) {
  if (e.isComposing || e.keyCode === 229) return;
  if (historyKey(e, row)) return;
  const i = rows.indexOf(row);
  const text = row.el.querySelector(".text");
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitRow(row); playFrom(i); return; }
  if (e.key === "Escape") { stopAll(); hidePop(); return; }
  // → at the end of a range's words whose acting is still empty, [words|](): the caret steps over ]( into
  // the parens, where the acting is offered, as typing ] there does.
  if (e.key === "ArrowRight" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && parseRaw(readRow(row)).kind === "dialogue") {
    const sel = getSelection();
    if (sel.rangeCount && sel.isCollapsed) {
      const body = text.textContent, at = caretOffset(text);
      if (body[at] === "]" && OPEN(body[at + 1]) && CLOSE(body[at + 2]) && body.lastIndexOf("[", at) >= 0) {
        e.preventDefault();
        placeCaret(text, at + 2);
        acUpdate();
        return;
      }
    }
  }
  // Enter among the words of a range whose acting is still empty would cut the mark in two lines:
  // it goes on to the acting instead, as → at its end does.
  if (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && parseRaw(readRow(row)).kind === "dialogue") {
    const sel = getSelection();
    if (sel.rangeCount && sel.isCollapsed) {
      const body = text.textContent, at = caretOffset(text);
      const o = body.lastIndexOf("[", at - 1);
      const j = o >= 0 ? closingAt(body, o) : -1;
      if (o >= 0 && j >= at && OPEN(body[j + 1]) && CLOSE(body[j + 2])) {
        e.preventDefault();
        placeCaret(text, j + 2);
        acUpdate();
        return;
      }
    }
  }
  if (e.key === "Enter") {
    e.preventDefault();
    const body = text.textContent;
    // In the name or the acting of the line: cut at the head of its words.
    const off = Math.max(caretOffset(text), headLen(body));
    text.textContent = body.slice(0, off);
    const rest = body.slice(off);
    row.dirty = true;               // the text was just cut at the caret: read it, not row.raw
    row.raw = readRow(row);
    row.dirty = false;
    paintRow(i);
    // A new line keeps the speaker of the line above, or of the last one who spoke above it (after a
    // scene or a memo), so a line almost always has someone; @ at its head changes who.
    const speaker = speakerNear(i);
    const nraw = speaker ? `@${speaker} ${rest}` : rest;
    const nr = makeRow(nraw);
    rows.splice(i + 1, 0, nr);
    row.el.after(nr.el);
    paintRow(i + 1);
    placeHead(nr);
    save();
    return;
  }
  // Backspace at the head of a line just turned into a scene or a memo by its mark: back as it was.
  if (e.key === "Backspace" && row.before != null && caretOffset(text) === 0 && getSelection().isCollapsed) {
    e.preventDefault();
    const body = text.textContent, mark = parseRaw(row.raw).kind === "heading" ? "#" : "//";
    const was = lstrip(row.before), head = was.slice(0, headLen(was));
    row.raw = row.before; row.before = null;
    text.textContent = head + mark + body;
    row.dirty = true;
    paintRow(i);
    placeCaret(text, head.length + mark.length);
    return;
  }
  // Backspace at the head of a dialogue line's words does not eat into its name: an empty line goes,
  // else the words join the line above, as in any editor.
  if (e.key === "Backspace" && getSelection().isCollapsed && parseRaw(row.raw).kind === "dialogue" && caretOffset(text) === headLen(text.textContent) && text.textContent !== "" && rows.length > 1 && i > 0 && parseRaw(rows[i - 1].raw).kind === "dialogue") {
    e.preventDefault();
    const words = text.textContent.slice(headLen(text.textContent));
    const prev = rows[i - 1];
    rows.splice(i, 1);
    row.el.remove();
    if (words) {
      const pt = openText(prev);
      const was = pt.textContent;
      pt.textContent = was + words;
      // The join is one step of the script's history: written now, so Ctrl+Z takes it back.
      prev.raw = readRow(Object.assign(prev, { dirty: true }));
      prev.dirty = false;
      pt.focus();
      placeCaret(pt, was.length);
      fitHead(prev);
    } else {
      const pt = openText(prev);
      pt.focus();
      placeCaret(pt, pt.textContent.length);
    }
    save();
    return;
  }
  // Delete at the end of a line takes in the line below, as Backspace at its head would: an empty one
  // goes, a dialogue line's words join this one without its name.
  if (e.key === "Delete" && getSelection().isCollapsed && caretOffset(text) === text.textContent.length && i + 1 < rows.length) {
    const next = rows[i + 1], nb = srcBody(next);
    const both = parseRaw(row.raw).kind === "dialogue" && parseRaw(next.raw).kind === "dialogue";
    if (nb === "" || text.textContent === "" || both) {
      e.preventDefault();
      const was = text.textContent;
      if (was === "" && nb !== "") { rows.splice(i, 1); row.el.remove(); placeCaret(openText(next), 0); save(); return; }
      rows.splice(i + 1, 1);
      next.el.remove();
      if (nb !== "") {
        text.textContent = was + nb.slice(headLen(nb));
        row.raw = readRow(Object.assign(row, { dirty: true }));
        row.dirty = false;
        placeCaret(text, was.length);
        fitHead(row);
      }
      save();
      return;
    }
  }
  if (e.key === "Backspace" && text.textContent === "" && rows.length > 1) {
    e.preventDefault();
    rows.splice(i, 1);
    row.el.remove();
    const prev = rows[Math.max(0, i - 1)];
    placeCaret(prev.el.querySelector(".text"), 1e9);
    save();
    return;
  }
  // Alt+↑↓ moves the line, as in Cosense.
  // Home goes to the head of the words first, then to the head of the line (the name).
  if (e.key === "Home" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const h = headLen(text.textContent), at = caretOffset(text);
    if (h > 0 && at !== h) { e.preventDefault(); placeCaret(text, h); return; }
  }
  if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    const j = e.key === "ArrowUp" ? i - 1 : i + 1;
    if (j < 0 || j >= rows.length) return;
    const off = caretOffset(text);
    commitRow(row);
    [rows[i], rows[j]] = [rows[j], rows[i]];
    if (j < i) rows[i].el.before(row.el); else rows[i].el.after(row.el);
    placeCaret(row.el.querySelector(".text"), off);
    save();
    return;
  }
  if ((e.key === "ArrowUp" && i > 0) || (e.key === "ArrowDown" && i < rows.length - 1)) {
    const d = e.key === "ArrowUp" ? -1 : 1;
    // Where the caret stands, read before anything changes. In a line that wraps, ↑ and ↓ move
    // between its own rows first, as the browser does; only from its top or bottom row to the next line.
    const sel = getSelection();
    const cr = sel.rangeCount ? (sel.getRangeAt(0).getClientRects()[0] || null) : null;
    const tb = text.getBoundingClientRect();
    const padTop = t => parseFloat(getComputedStyle(t).paddingTop) || 0;
    if (cr && (d < 0 ? cr.top > tb.top + padTop(text) + 13 : cr.bottom < tb.bottom - 18)) return;
    const was = caretOffset(text);
    const next = rows[i + d];
    e.preventDefault();
    const nt = openText(next);
    // The next line is opened and takes the keyboard first, so its head hangs out to the left and
    // its words are where they are drawn: the caret goes to the same place on the screen, among the
    // words, never into the name or the acting (← goes there).
    const head = headLen(nt.textContent);
    if (!cr) { placeCaret(nt, Math.max(head, Math.min(was, typedLength(nt)))); return; }
    const x = cr.left;
    nt.focus();
    fitHead(next);
    const nb = nt.getBoundingClientRect();
    const y = d < 0 ? nb.bottom - 18 : nb.top + padTop(nt) + 13;
    const words = rangeAt(nt, head, head);
    const wl = words ? (words.getClientRects()[0] || words.getBoundingClientRect()).left : nb.left;
    const cx = Math.max(wl + 1, Math.min(nb.right - 1, x));
    let off = offsetAtPoint(nt, cx, y);
    if (off === null) off = x <= wl + 6 ? head : typedLength(nt);
    placeCaret(nt, Math.max(head, off));
  }
}

function currentText() {
  return rows.map(r => (r.dirty ? readRow(r) : r.raw)).join("\n") + (trailingNewline ? "\n" : "");
}

// Undo works on the whole script: each save remembers the text before it.
// While a row is being typed in, the browser's own undo handles that row.
const undoStack = [];
const redoStack = [];
// The script as it is now, kept as a step to go back to; not twice, when a change is sent again.
function keepStep(step = snapshot()) {
  const top = undoStack[undoStack.length - 1];
  redoStack.length = 0;
  if (top && JSON.stringify(top) === JSON.stringify(step)) return;
  undoStack.push(step);
  if (undoStack.length > 200) undoStack.shift();
}
// Changed so much elsewhere that the two cannot be put together. What was written here is a step to
// go back to; not when another script is about to stand here.
async function overtaken(text) {
  await refresh(true);
  if (entering) { flash(T`「${$("title").textContent}」がほかで書き換えられたため、直前の編集を保存できませんでした`, 8000); return; }
  undoStack.push({ text, tl: snapshot().tl });
  flash(T`台本がほかで大きく書き換えられたため、読み込み直しました。「元に戻す」で、あなたの編集に戻せます。`, 8000);
}
function save(fromHistory) {
  return inTurn(async () => {
    const path = state && state.path, text = rows.map(r => r.raw).join("\n") + (trailingNewline ? "\n" : "");
    if (state && text === state.text) { version = state.version; baseText = text; return; }
    sentText = text;
    if (state && !fromHistory) keepStep();
    const res = await send("PUT", "/api/script", { path, text, base: version });
    if (res.status === 409) return overtaken(text);
    if (!res.ok) throw await refusal(res);
    const v = await saved(res);
    if (path !== state.path) return;
    version = v;
    baseText = text;
    await refresh(false).catch(console.error);   // it is saved all the same
  });
}
// A step of the history: the script's words and the timeline as they were. Undone, both are put
// back: a line taken away comes back with its takes, its gap and its level.
const snapshot = () => ({ text: state.text, tl: JSON.parse(JSON.stringify(TL())) });
// A change made on the timeline, kept as a step to undo, one after another. `now` puts it in what is
// known of the timeline at once; an older answer does not take it back while it is being sent.
let tlQueue = Promise.resolve(), settling = 0;
async function numbering() {
  await saving;
  const { lines, path } = await getJson("/api/state");
  if (path !== state.path) throw new Error("another script is open");
  return row => {
    const i = rows.indexOf(row);
    let at = null;
    lines.forEach((l, k) => { if (l.raw === row.raw && (at === null || Math.abs(k - i) < Math.abs(at - i))) at = k; });
    return at === null ? null : lines[at].dialogue;
  };
}
// `send` is given what finds a line's number in the script as it is by then: lines above it may have
// come or gone, here or by another program, since it was pressed.
function tlEdit(send, now) {
  const tl = now && snapshot().tl;
  if (now) { settling++; now(); timelineKey = ""; paintTimeline(); }
  const done = tlQueue.then(async () => {
    try {
      await saving;
      keepStep(tl ? { text: state.text, tl } : snapshot());
      await send(await numbering());
    } finally { if (now) settling--; }
    await refresh(false);
  });
  tlQueue = done.catch(err => { console.error(err); flash(T`タイムラインの変更を保存できませんでした`); });
  return done;
}
async function stepHistory(from, to, label) {
  // A line being typed is a step of its own.
  for (const r of rows) commitRow(r);
  await tlQueue;
  await saving;
  if (!from.length) { flash(label === "undo" ? T`これ以上は戻せません` : T`やり直せる操作がありません`, 1500); return; }
  const keep = focusedIndex();
  const snap = from.pop();
  to.push(snapshot());
  timelineKey = "";
  if (snap.text === state.text) { await api("PUT", "/api/timeline", snap.tl); await refresh(false); return; }
  const text = snap.text;
  const was = state.text;
  makeRows(text);
  paintRows(true);
  version = state.version;   // from the script as it is now to the one before
  await save(true);
  await api("PUT", "/api/timeline", snap.tl);
  await refresh(false);
  // The caret where the script changed: the first line that differs, at its first different letter.
  const a = was.split("\n"), b = text.split("\n");
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (i >= rows.length) i = Math.min(keep ?? rows.length - 1, rows.length - 1);
  const row = rows[i];
  const was1 = a[i] || "";
  {
    const ob = (parseRaw(was1).kind === "dialogue" ? lstrip(was1) : parseRaw(was1).body) || "", nb = editBody(row);
    let k = 0;
    while (k < ob.length && k < nb.length && ob[k] === nb[k]) k++;
    placeCaret(openText(row), k);
  }
}
// One after another, however fast they are asked for.
let stepping = Promise.resolve();
const inSteps = (...a) => (stepping = stepping.then(() => stepHistory(...a)).catch(console.error));
const undo = () => inSteps(undoStack, redoStack, "undo");
const redo = () => inSteps(redoStack, undoStack, "redo");
$("undo").onmousedown = e => e.preventDefault();
$("redo").onmousedown = e => e.preventDefault();
// In the text the buttons do what the text's own Ctrl+Z / Ctrl+Y do, so they are always there and always mean the same.
$("undo").onclick = () => { if (view === "text") { plain.focus(); document.execCommand("undo"); } else undo(); };
$("redo").onclick = () => { if (view === "text") { plain.focus(); document.execCommand("redo"); } else redo(); };
function historyKey(e, row) {
  const k = e.key.toLowerCase();
  if (!(e.ctrlKey || e.metaKey) || (k !== "z" && k !== "y")) return false;
  // Text mode: the line is typed as it is, and the browser's own undo goes back a key at a time.
  // Rich: the line is drawn again at each key, so the browser has nothing to go back to; what was
  // typed is kept as a step of the script's history and that is undone.
  // Once all that was typed is taken back so (not by hand), the next step back is the script's; so is
  // what was written into the line here (a mark's other half, a word chosen), which the browser cannot take back.
  const forth = k === "y" || e.shiftKey;
  if (row && row.dirty && forth) return false;
  e.preventDefault();
  if (row && row.dirty) {
    const was = readRow(row);
    if (!row.undone || was !== row.raw) {
      document.execCommand("undo");
      if (readRow(row) !== was) return true;
    }
    // Nothing before it either: the line is left as it is, for the browser to redo.
    if (!undoStack.length && state.text.split("\n")[rows.indexOf(row)] === was) return true;
  }
  if (forth) redo(); else undo();
  return true;
}
document.addEventListener("keydown", e => {
  if (!$("view-script").hidden && !e.target.closest("input, textarea, .text, [contenteditable]")) historyKey(e, null);
  if (e.key === "Escape") { stopAll(); hidePop(); $("selbar").hidden = true; }
});

setPaintContext();
paintMarks();

// ---------- selection menu: [演技] [読み] over the selected characters ----------
const selbar = $("selbar");
selbar.addEventListener("mousedown", e => { if (!e.target.closest("input")) e.preventDefault(); });
let selTarget = null;   // {row, start, end, rect}
function selectionIn(text) {
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) return null;
  const r = s.getRangeAt(0);
  if (!text.contains(r.startContainer) || !text.contains(r.endContainer)) return null;
  const a = r.cloneRange(); a.selectNodeContents(text); a.setEnd(r.startContainer, r.startOffset);
  const start = a.toString().length;
  return { start, end: start + r.toString().length, rect: r.getBoundingClientRect() };
}
// What the chosen characters [start, end) of a line's text (as typed) can take. Only spoken words
// can: not an acting word, a bracket, a point or a reading. Acting goes on words outside any range
// (ranges do not nest) and around whole readings; a reading goes on words with none yet.
function canTake(body, start, end) {
  const no = { acting: false, reading: false, why: T`セリフの文字だけを選んでください` };
  let inRange = false, readings = [];
  if (start < headLen(body)) return { ...no, why: T`セリフの文字を選んでください` };
  const ps = pieces(body);
  const q = ps.find(q => q.t === "range" && start >= q.to && end <= q.to + q.wl);
  if (q) { inRange = true; readings = q.words.filter(r => r.t === "reading"); }
  else if (ps.some(q => (q.t === "range" || q.t === "point") && start < q.o + q.len && end > q.o)) return no;
  else readings = ps.filter(r => r.t === "reading");
  let cut = false, over = false;
  for (const r of readings) {
    const a = r.o, b = r.o + r.len;
    if (start < b && end > a) over = true;
    if ((start > a && start < b) || (end > a && end < b)) cut = true;
  }
  return {
    acting: !inRange && !cut,
    reading: !over,
    why: inRange ? T`演技は重ねて付けられません。変更するには、付いている演技を押してください` : cut ? T`読みの付いた言葉は、全体を選んでください` : over ? T`すでに読みが付いています` : "",
  };
}

// ⊕ after the last letter of a dialogue line being typed in, when the caret stands there (never in
// the middle of the words, where it would sit on them): pressed, the window of sounds opens, and the
// one chosen goes in at the caret as (あくび). It fades in once the hand rests, and is gone at once
// when a key is pressed.
const plus = el("button", "plus");
plus.innerHTML = svg("plus");
plus.title = T`ここに音（笑い・ため息・あくびなど）を入れる`;
plus.hidden = true;
document.body.appendChild(plus);
plus.addEventListener("mousedown", e => e.preventDefault());
let plusAt = null, plusTimer = 0;
function hidePlus() { clearTimeout(plusTimer); plus.classList.remove("on"); plus.hidden = true; plusAt = null; }
function paintPlus(row) {
  const t = row && row.el.querySelector(".text");
  const s = getSelection();
  if (!t || !s.rangeCount || !s.isCollapsed || document.activeElement !== t || t.dataset.rendered || parseRaw(readRow(row)).kind !== "dialogue") { hidePlus(); return; }
  const at = caretOffset(t);
  if (at !== t.textContent.length || !t.textContent.slice(headLen(t.textContent)).trim()) { hidePlus(); return; }
  if (plusAt && plusAt.row === row && plusAt.at === at && !plus.hidden) return;
  hidePlus();
  const r = s.getRangeAt(0).getClientRects()[0] || t.getBoundingClientRect();
  plus.style.left = `${r.right + 8}px`;
  plus.style.top = `${r.top + r.height / 2 - 11}px`;
  plusAt = { row, at };
  plusTimer = setTimeout(() => { plus.hidden = false; requestAnimationFrame(() => plus.classList.add("on")); }, 450);
}
plus.addEventListener("click", () => {
  if (!plusAt) return;
  const { row, at } = plusAt;
  const rect = plus.getBoundingClientRect();
  hidePlus();
  selTarget = { row, start: at, end: at, rect, collapse: true };
  selbar.textContent = "";
  selbar.className = "asking picker";
  selbar.anchor = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  candidatePicker(selbar, "sound", T`音`, c => editSel((a, x, b) => [`${a}(${escWords(c.label)})${b}`, a.length + escWords(c.label).length + 2]));
});
editor.addEventListener("scroll", hidePlus, true);
// Any press anywhere but on it puts it away (a press in the words shows it again if the caret ends
// up at the end of the line); so does leaving the line or the window.
document.addEventListener("mousedown", e => { if (e.target !== plus && !plus.contains(e.target)) hidePlus(); }, true);
document.addEventListener("pointerdown", e => { if (e.target !== plus && !plus.contains(e.target)) hidePlus(); }, true);
editor.addEventListener("focusout", () => setTimeout(() => { if (!editor.contains(document.activeElement)) hidePlus(); }, 0));
addEventListener("blur", hidePlus);
// A press that leaves the caret where it was changes no selection: the plus is looked at again
// once the hand is up, so it comes back when the caret is still at the end of the line.
document.addEventListener("mouseup", () => setTimeout(() => {
  if (selbar.classList.contains("asking") || selbar.contains(document.activeElement)) return;
  paintPlus(rows.find(r => r.el.classList.contains("focus")));
}, 0));

// ---------- typing a mark ----------
// In a dialogue line being typed in, a mark's opening writes its whole shape: [ writes [](), the caret
// between [ and ] for the words. ] there steps over ]( into the acting's parens, and with the caret
// there the window of actings opens. A ( standing alone writes () and opens the window of sounds.
// 「 counts as [ (and 」 as ]) when the setting says so, as （ counts as (; what is written is always [ ] ( ).
function typedMark(row) {
  const t = row.el.querySelector(".text");
  const s = getSelection();
  if (t.dataset.rendered || document.activeElement !== t || !s.rangeCount || !s.isCollapsed) return;
  if (parseRaw(readRow(row)).kind !== "dialogue") return;
  const body = t.textContent, at = caretOffset(t), ch = body[at - 1];
  if (!ch || body[at - 2] === "\\") return;
  const set = (next, caret) => { t.textContent = next; placeCaret(t, caret); row.dirty = true; };
  // `(` right after the name, or at the head of the words of a line with no acting yet: the line's
  // own acting, asked in its window.
  const without = body.slice(0, at - 1) + body.slice(at);
  if (OPEN(ch) && at === 1 && !parseRaw(row.raw).acting) {
    set(without, 0);
    const lab = row.el.querySelector(":scope > .lineact > .in");
    const r = (lab || t).getBoundingClientRect();
    lineActingPicker(row, { left: r.left, right: r.left + 1, top: r.top, bottom: r.bottom }, true, 0);
    return;
  }
  // In the name or the acting: letters, no marks.
  if (at <= headLen(body)) return;
  // Typed before words, it is the head of a range around them: it stays alone, as typed.
  if (isOpenKey(ch) && (at >= body.length || SPACE(body[at]))) { set(`${body.slice(0, at - 1)}[]()${body.slice(at)}`, at); return; }
  if (isCloseKey(ch) && body[at] === "]" && OPEN(body[at + 1])) { set(body.slice(0, at - 1) + body.slice(at), at + 1); return; }
  if (OPEN(ch) && !CLOSE(body[at])) {
    set(`${body.slice(0, at - 1)}()${body.slice(at)}`, at);
  }
}
// Backspace right after the opening of an empty mark takes the whole empty mark: [|]() or (|).
function pairBack(row) {
  const t = row.el.querySelector(".text");
  const s = getSelection();
  if (t.dataset.rendered || !s.rangeCount || !s.isCollapsed) return false;
  const body = t.textContent, at = caretOffset(t);
  let a = -1, b = -1;
  if (body[at - 1] === "[" && body[at] === "]" && OPEN(body[at + 1]) && CLOSE(body[at + 2])) { a = at - 1; b = at + 3; }
  else if (OPEN(body[at - 1]) && CLOSE(body[at])) {
    a = at - 1; b = at + 1;
    if (body[a - 1] === "]" && body[a - 2] === "[") a -= 2;
    else if (body[a - 1] === "]") {
      // [words]() with its acting emptied: the words stay, without their brackets.
      let i = a - 2;
      while (i >= 0 && !(body[i] === "[" && body[i - 1] !== "\\" && closingAt(body, i) === a - 1)) i--;
      if (i >= 0) {
        t.textContent = body.slice(0, i) + body.slice(i + 1, a - 1) + body.slice(b);
        placeCaret(t, a - 2);
        row.dirty = true;
        idleCommit(row);
        return true;
      }
    }
  }
  if (a < 0) return false;
  t.textContent = body.slice(0, a) + body.slice(b);
  placeCaret(t, a);
  row.dirty = true;
  idleCommit(row);
  return true;
}
function onSelection() {
  if (selbar.contains(document.activeElement) || selbar.classList.contains("asking")) { hidePlus(); return; }
  const row = rows.find(r => r.el.classList.contains("focus"));
  paintPlus(row);
  // A rich line keeps its own choice (afterMove).
  // While the hand is still dragging over a shown line, the window waits for it to let go.
  if (row && row.el.querySelector(".text").pressing) return;
  // On a Mac the words being converted are selected too, by the conversion and not by the hand.
  const sel = !composing && row && parseRaw(readRow(row)).kind === "dialogue" ? selectionIn(row.el.querySelector(".text")) : null;
  if (!sel) { selbar.hidden = true; selTarget = null; return; }
  paintSelbar(row, sel);
}
function paintSelbar(row, sel) {
  selTarget = { row, ...sel };
  selbar.className = "";
  selbar.textContent = "";
  const ok = canTake(srcBody(row), sel.start, sel.end);
  const btn = (label, title, fn, can) => {
    const b = el("button", "", label);
    b.title = can ? title : ok.why;
    b.disabled = !can;
    if (can) b.onclick = fn;
    selbar.appendChild(b);
  };
  btn(T`演技`, T`選んだ範囲に演技を付ける（[範囲](演技)）。行をすべて選ぶと、行全体の演技になります`, askActing, ok.acting);
  btn(T`読み`, T`選んだ文字に読みを付ける（[漢字 =よみ]）`, askReading, ok.reading);
  selbar.hidden = false;
  selbar.anchor = { left: sel.rect.left, right: sel.rect.right, top: sel.rect.top, bottom: sel.rect.bottom };
  placeSelbar();
}

// The chosen characters stay marked while the window has the keyboard, without touching the text.
function rangeAt(text, start, end) {
  const r = document.createRange();
  const walk = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  let pos = 0, n, setStart = false;
  while ((n = walk.nextNode())) {
    const len = n.data.length;
    if (!setStart && start <= pos + len) { r.setStart(n, start - pos); setStart = true; }
    if (setStart && end <= pos + len) { r.setEnd(n, end - pos); return r; }
    pos += len;
  }
  return setStart ? r : null;
}
function markSelection(t) {
  if (!window.CSS || !CSS.highlights || !t || t.start === t.end) return;
  const r = rangeAt(t.row.el.querySelector(".text"), t.start, t.end);
  if (r) CSS.highlights.set("cue-sel", new Highlight(r));
}
function unmarkSelection() { if (window.CSS && CSS.highlights) CSS.highlights.delete("cue-sel"); }

function editSel(fn, stayShown) {
  const t = selTarget;
  if (!t) return;
  const text = t.row.el.querySelector(".text");
  const body = srcBody(t.row);
  const [next, caret] = fn(body.slice(0, t.start), body.slice(t.start, t.end), body.slice(t.end));
  // Changed from its label: the line was not being edited, and is drawn again as it is shown.
  if (stayShown && document.activeElement !== text) {
    const p = parseRaw(t.row.raw);
    t.row.raw = rawFrom(p.kind, p.speaker, next, p.acting);
    t.row.dirty = false;
    closeSelbar(true);
    const i = rows.indexOf(t.row);
    if (i >= 0) paintRow(i);
    save();
    return;
  }
  delete text.dataset.rendered;
  text.textContent = next;
  if (stayShown) { t.row.dirty = true; closeSelbar(); return; }
  text.focus();
  t.row.dirty = true;
  closeSelbar();
  commitRow(t.row);
  placeCaret(text, caret);
}
// Closing gives the line back. The line stayed as it was (source, marked) while the window was open;
// if the keyboard does not go back to it, it now shows acting and readings again.
function closeSelbar(keepLine) {
  const row = selTarget && selTarget.row;
  selbar.hidden = true; selbar.className = ""; selTarget = null; selbar.anchor = null;
  unmarkSelection();
  // The window of a range being made closed without a name: the brackets go, the words stay.
  if (row && !keepLine && !row.el.contains(document.activeElement)) {
    row.el.classList.remove("focus");
    commitRow(row);
    const i = rows.indexOf(row);
    if (i >= 0) paintRow(i);
    paintNote();
  }
}
// Esc: back to the line with the same characters chosen.
function backToLine() {
  const t = selTarget;
  closeSelbar(true);
  if (!t) return;
  const text = t.row.el.querySelector(".text");
  text.focus();
  const r = rangeAt(text, t.collapse ? t.end : t.start, t.end);
  if (r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
}
// Centred over the chosen words, a little above them if it fits, else below; never over them. It is
// placed once, when it opens: typing in it changes what is inside, not where it is or how big.
function placeSelbar() {
  const r = selbar.anchor;
  if (!r || selbar.hidden) return;
  const gap = 12, edge = 8;
  const above = r.top - gap - edge, below = window.innerHeight - r.bottom - gap - edge;
  const body = selbar.querySelector(".pk-body");
  if (body) {
    body.style.maxHeight = "";
    const rest = selbar.offsetHeight - body.offsetHeight;
    body.style.maxHeight = `${Math.max(80, Math.min(body.scrollHeight, 200, Math.max(above, below) - rest))}px`;
  }
  const h = selbar.offsetHeight, w = selbar.offsetWidth;
  // The small bar of buttons sits over the chosen words; a window of candidates opens under them,
  // its left edge at their first letter, so it hides the lines after, not the ones being read.
  let top, left;
  if (body) {
    top = h <= below || below >= above ? r.bottom + gap : r.top - gap - h;
    left = r.left - 8;
  } else {
    top = h <= above ? r.top - gap - h : r.bottom + gap;
    left = (r.left + (r.right ?? r.left)) / 2 - w / 2;
  }
  selbar.style.left = `${Math.max(edge, Math.min(window.innerWidth - w - edge, left))}px`;
  selbar.style.top = `${Math.max(edge, top)}px`;
}

// Colours of the groups: Plutchik's eight basic emotions, in the colours of his wheel, and grey for
// what is not a feeling (plain voice, narration, manner of speaking, body sounds, pauses).
const GROUP_COLORS = {
  joy: ["#FFF1A8", "#6E5A00"], trust: ["#DDF2C4", "#3D6416"], fear: ["#C9EBD3", "#1E6238"], surprise: ["#CDEBF2", "#1C5F70"],
  sadness: ["#D3E0F7", "#284A86"], disgust: ["#E6DAF3", "#553585"], anger: ["#FFD5D0", "#A12A20"], anticipation: ["#FFE1C2", "#93500A"],
  none: ["#EDEDED", "#444444"], nsfw: ["#F7D3E4", "#8E1F55"],
};
const groupColor = g => forTheme(GROUP_COLORS[g] || ["#ECECEC", "#444444"]);
// A group's small dot: the hue of its place on the wheel, strong enough to tell the groups apart at
// a glance, and of one middle lightness, so no group glares and none sinks into the page. The page
// sets only the lightness: a little darker on the light page, a little lighter on the dark one.
const GROUP_HUES = { joy: 95, trust: 130, fear: 160, surprise: 215, sadness: 262, disgust: 305, anger: 27, anticipation: 58, nsfw: 350 };
const groupDot = g => {
  const h = GROUP_HUES[g];
  if (h == null) return isDark() ? "oklch(0.62 0 0)" : "oklch(0.68 0 0)";
  // Yellow reads as olive at the others' lightness, so it alone is lighter.
  const up = g === "joy" ? 0.09 : 0;
  return isDark() ? `oklch(${0.70 + up} 0.14 ${h})` : `oklch(${0.64 + up} 0.16 ${h})`;
};
// One emoji for each group, on the menus' tabs and headings.
const GROUP_EMOJI = { used: "🕘", joy: "😊", trust: "🤝", fear: "😨", surprise: "😲", sadness: "😢", disgust: "😒", anger: "😠", anticipation: "🤩", none: "💬", nsfw: "💋" };
// The actings (or sounds) near `q`, all for "", under the names of the page's language: what is picked
// is written into the script so. The script itself may have either. null: no answer.
async function actingLike(want, q) {
  const pal = await getJson(`/api/acting?want=${want}&q=${encodeURIComponent(q)}`).catch(() => null);
  if (pal && LANG !== "ja") for (const c of pal.items) c.label = c.en;
  return pal;
}
// The whole list of each kind, loaded once, so a window opens at its full size at once.
const palettes = {};
function loadPalette(want) {
  if (!palettes[want]) palettes[want] = actingLike(want, "").then(x => {
    const pal = x || { groups: [], items: [] };
    // Its colour, known at once for what is picked from it (before the server tells).
    for (const c of want === "acting" ? pal.items : []) if (!pickedGroup.has(c.label)) pickedGroup.set(c.label, c.group);
    return pal;
  });
  return palettes[want];
}
loadPalette("acting");
loadPalette("sound");

// How often each entry is used in this script: ranges for acting, points for sounds.
function usedInScript(want, pal) {
  const counts = new Map();
  const conv = (state && state.acting && state.acting[want === "sound" ? "sound" : "acting"]) || {};
  const add = w => {
    w = w.trim().replace(/[。、]$/, "");
    const c = pal.items.find(c => c.label === w) || (conv[w] && pal.items.find(c => c.tag === conv[w].tag));
    if (c) counts.set(c, (counts.get(c) || 0) + 1);
  };
  for (const r of rows) {
    const l = parseRaw(r.raw || "");
    if (l.kind !== "dialogue") continue;
    if (want === "acting" && l.acting) add(l.acting);
    for (const p of pieces(l.body)) {
      if (want === "sound" && p.t === "point") add(p.w);
      if (want === "acting" && p.t === "range") add(p.acting);
    }
  }
  return [...counts].sort((x, y) => y[1] - x[1]);
}

// A list in two columns: what this script uses first, then every entry by group, a small dot of the
// group's colour on each. Typing in the field shows the nearest instead; the window keeps its size.
async function candidatePicker(box, want, cap, onPick, onRemove, current, extra = {}) {
  const pal = await loadPalette(want);
  if (!box.classList.contains("asking")) return;
  // Few words: the field, the tabs, the list. What it is for is told by where it opened.
  const search = el("label", "pk-search");
  search.innerHTML = svg("search");
  search.title = cap;
  const inp = el("input");
  // The field says what the window puts in, so a filler is not taken for an acting.
  inp.placeholder = want === "sound" ? T`フィラー` : extra.alone ? T`セリフの演技` : cap === T`この行全体の演技` ? T`行の演技` : T`範囲の演技`;
  search.appendChild(inp);
  // × empties the field, as in any search box; it is there only while something is written.
  const clear = el("button", "pk-clear");
  clear.innerHTML = svg("x");
  clear.title = T`検索をクリア`;
  clear.hidden = true;
  clear.onmousedown = e => e.preventDefault();
  clear.onclick = () => { inp.value = ""; inp.dispatchEvent(new Event("input")); inp.focus(); };
  inp.addEventListener("input", () => { clear.hidden = !inp.value; });
  search.appendChild(clear);
  const top = el("div", "pk-top");
  top.appendChild(search);
  if (onRemove) {
    const x = el("button", "pk-remove");
    x.innerHTML = svg("trash");
    x.title = want === "sound" ? T`この音を削除` : T`演技を外す（文字は残ります）`;
    x.onmousedown = e => e.preventDefault();
    x.onclick = onRemove;
    top.appendChild(x);
  }
  const bodyEl = el("div", "pk-body");
  box.append(top, bodyEl);
  if (extra.foot) {
    box.append(extra.foot);
    extra.foot.onkeydown = e => { if (e.key === "Escape") { e.preventDefault(); extra.onCancel(); } };
  }
  const typed = () => ({ q: inp.value.trim() });
  const pick = c => onPick(c);
  const freeIn = q => extra.onFree(q);
  const names = Object.fromEntries(pal.groups);
  const item = (c, count) => {
    const b = el("button", "pk-item");
    // The same marker colour the words get in the text, so the two are seen to go together.
    const sw = el("span", "pk-sw");
    sw.style.background = groupDot(c.group);
    sw.dataset.g = c.group;
    b.append(sw, el("span", "pk-label", c.label));
    b.onclick = () => pick(c);
    return b;
  };

  // As in an emoji picker: a row of emoji above that jumps to a group and shows the one in view,
  // and a small heading over each group that stays at the top while its group scrolls under it.
  const tabs = el("div", "pk-tabs");
  top.after(tabs);
  const list = el("div", "pk-list");
  bodyEl.appendChild(list);
  const all = [];
  const blocks = [];
  // The group last pressed stays lit, though the end of the list cannot scroll it to the top.
  let pressed = null;
  const block = (key, title, emoji, n) => {
    const sec = el("section", "pk-sec");
    const h = el("div", "pk-head");
    h.textContent = title;
    const g = el("div", "pk-grid");
    sec.append(h, g);
    list.appendChild(sec);
    const r = el("button", "pk-tab", emoji);
    r.title = title;
    r.onmousedown = e => e.preventDefault();
    r.onclick = () => { pressed = r; bodyEl.scrollTop = sec.offsetTop - list.offsetTop; paintRail(); };
    tabs.appendChild(r);
    blocks.push([sec, r]);
    return g;
  };
  // alone: a line that is in no script.
  const used = extra.alone ? [] : usedInScript(want, pal);
  if (used.length) {
    const g = block("used", T`この台本で使った`, GROUP_EMOJI.used, used.length);
    for (const [c, n] of used) { const b = item(c, n); g.appendChild(b); all.push([c, b]); }
  }
  for (const [key, name] of pal.groups) {
    const cs = pal.items.filter(c => c.group === key);
    if (!cs.length) continue;
    const g = block(key, told(name), GROUP_EMOJI[key] || GROUP_EMOJI.none, cs.length);
    for (const c of cs) { const b = item(c); g.appendChild(b); all.push([c, b]); }
  }
  const paintRail = () => {
    const top = bodyEl.scrollTop + list.offsetTop + 4;
    let cur = blocks[0];
    for (const x of blocks) if (x[0].offsetTop <= top) cur = x;
    if (pressed) cur = blocks.find(x => x[1] === pressed) || cur;
    for (const x of blocks) x[1].classList.toggle("on", x === cur && !typed().q);
  };
  bodyEl.addEventListener("scroll", paintRail);
  bodyEl.addEventListener("wheel", () => { pressed = null; }, { passive: true });
  const whole = [...list.childNodes];
  const grid = list;
  let found = [], hot = -1, seq = 0, soon = false;
  const choices = () => (typed().q ? found : all);
  const paintHot = () => {
    box.querySelectorAll(".pk-item.hot").forEach(b => b.classList.remove("hot"));
    const x = choices()[hot];
    if (x) { x[1].classList.add("hot"); x[1].scrollIntoView({ block: "nearest" }); }
  };
  const showFound = () => {
    grid.textContent = "";
    paintRail();
    const q = typed().q, full = inp.value.trim();
    if (!q) { grid.append(...whole); return; }
    // A word not in the list can be put in as it is, with a press as well as with Enter.
    const free = () => {
      if (!extra.onFree) return null;
      const b = el("button", "pk-item pk-free");
      b.append(el("span", "pk-label", T`「${full}」のまま入れる`));
      b.onmousedown = e => e.preventDefault();
      b.onclick = () => freeIn(full);
      return b;
    };
    // Until the search by meaning is ready, only names with these letters are found.
    if (soon) grid.appendChild(el("div", "pk-empty", T`似た言葉の検索を準備中…`));
    if (!found.length) { const f = free(); if (f || !soon) grid.appendChild(f || el("div", "pk-empty", T`近いものが見つかりません`)); return; }
    const g = el("div", "pk-grid near");
    for (const x of found) g.appendChild(x[1]);
    grid.appendChild(g);
    const f = free();
    if (f) grid.appendChild(f);
  };
  let asked = "";
  const ask = async () => {
    const q = typed().q;
    const my = ++seq;
    if (!q || (extra.onFree && /^[=＝]/.test(q))) asked = q;
    if (!q) { found = []; hot = -1; showFound(); paintHot(); return; }
    // =よみ: the words' reading, not an acting.
    if (extra.onFree && /^[=＝]/.test(q)) {
      found = []; hot = -1; grid.textContent = ""; paintRail();
      if (q.length > 1) grid.appendChild(el("div", "pk-empty", T`読み：${q.slice(1).trim()}`));
      return;
    }
    const x = await actingLike(want, q);
    if (my !== seq || !x) return;
    soon = !!x.status && x.status.state === "loading";
    found = x.items.map(c => [c, item(c)]);
    // What is shown is now of these words, not before.
    asked = q;
    hot = 0;
    showFound();
    paintHot();
    // Asked for again once it is, if the same words still stand there.
    while (soon) {
      await new Promise(f => setTimeout(f, 700));
      if (my !== seq || !inp.isConnected) return;
      const s = await actingLike(want, "");
      if (my !== seq || !inp.isConnected) return;
      if (s && s.status.state !== "loading") { ask(); return; }
    }
  };
  let timer = 0;
  // What is written is taken: the nearest candidate, else (for a range being made) the words as typed.
  const take = async () => {
    clearTimeout(timer);
    const q = typed().q, full = inp.value.trim();
    if (!full) return;
    if (extra.onFree && /^[=＝]/.test(full)) { extra.onFree(full); return; }
    if (q !== asked) await ask();
    if (inp.value.trim() !== full || !inp.isConnected) return;
    const x = q === asked && choices()[Math.max(0, hot)];
    if (x) pick(x[0]); else if (extra.onFree) freeIn(full);
  };
  const closers = /[ 　\]」］]/g;
  const typedIn = () => {
    if (extra.onInput) extra.onInput(inp.value);
    if (extra.closers && closers.test(inp.value)) { inp.value = inp.value.replace(closers, ""); if (extra.onInput) extra.onInput(inp.value); take(); return; }
    clearTimeout(timer);
    timer = setTimeout(ask, 150);
  };
  // Moved to with the arrows: Enter takes that entry, whatever is typed.
  let arrowed = false;
  inp.addEventListener("input", e => { arrowed = false; if (e.isComposing) { if (extra.onInput) extra.onInput(inp.value); return; } typedIn(); });
  inp.addEventListener("compositionend", () => setTimeout(typedIn));
  inp.addEventListener("keydown", e => {
    if (e.isComposing) return;
    const n = choices().length;
    if (e.key === "Escape") { e.preventDefault(); if (extra.onCancel) extra.onCancel(); else backToLine(); return; }
    // Backspace with nothing typed: going back past where the window was asked for.
    if (e.key === "Backspace" && !inp.value && extra.onBack) { e.preventDefault(); extra.onBack(); return; }
    if (e.key === "Enter" && inp.value.trim() && !arrowed) { e.preventDefault(); take(); return; }
    if (!n) return;
    // Two columns: up and down go a row, left and right one entry.
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
    if (step) { e.preventDefault(); arrowed = true; hot = hot < 0 ? 0 : (hot + step + n) % n; paintHot(); }
    if (e.key === "Enter" && choices()[Math.max(0, hot)]) { e.preventDefault(); pick(choices()[Math.max(0, hot)][0]); }
  });
  // What is there now: chosen from the start, so arrows go on from it.
  // What is there now is marked; the lit one is chosen, so arrows go on from it, and the list
  // opens at it, in its group rather than among the ones this script used.
  function markCur() {
    box.querySelectorAll(".pk-item.cur").forEach(b => b.classList.remove("cur"));
    const now = current ? [current] : [];
    const first = hot < 0;
    now.forEach(part => {
      const conv = (state && state.acting && state.acting[want === "sound" ? "sound" : "acting"][part]) || null;
      const k = all.findLastIndex(([c]) => c.label === part || (conv && c.tag === conv.tag));
      if (k < 0) return;
      all.filter(([c]) => c === all[k][0]).forEach(([, b]) => b.classList.add("cur"));
      if (first) hot = k;
    });
    if (first) paintHot();
  }
  markCur();
  box.hidden = false;
  placeSelbar();
  // The list keeps this height while words are typed, so the window does not jump.
  bodyEl.style.height = `${bodyEl.offsetHeight}px`;
  if (box.keepScroll != null) { bodyEl.scrollTop = box.keepScroll; box.keepScroll = null; }
  // Its group from the top, whole; only when it lies further down than that shows, right under the group's name.
  else if (hot >= 0) {
    const b = all[hot][1], sec = b.closest(".pk-sec");
    bodyEl.scrollTop = sec.offsetTop - list.offsetTop;
    const r = b.getBoundingClientRect(), q = bodyEl.getBoundingClientRect();
    if (r.bottom > q.bottom) bodyEl.scrollTop += r.top - q.top - sec.firstChild.offsetHeight;
  }
  paintRail();
  inp.focus();
  return inp;
}
// A choice is put in and the window stays, open on what was just put in, so the next one can be tried.
function pickStay(row, start, edit, c) {
  const body = selbar.querySelector(".pk-body");
  const scroll = body ? body.scrollTop : null;
  editSel(edit, true);
  const text = row.el.querySelector(".text");
  const holder = [...text.querySelectorAll(".rg, .pt")].find(h => Number(h.dataset.o) === start);
  if (!holder) return;
  // Shown as what was chosen at once; the line is not painted again while the window is open.
  holder.classList.remove("err");
  if (holder.classList.contains("rg")) {
    holder.style.background = groupColor(c.group)[0];
    const lab = holder.querySelector(".lab");
    lab.classList.remove("err");
    fillRangeLabel(lab, c.label);
  }
  selbar.keepScroll = scroll;
  openMark(row, holder.classList.contains("pt") ? holder : holder.querySelector(".lab"));
}
// A label over a range or a point, pressed in a line as it is shown: the same window as when it was
// put in, to choose another one or take it out.
function openMark(row, mark) {
  const holder = mark.classList.contains("pt") ? mark : mark.parentElement;
  const o = Number(holder.dataset.o);
  const p = pieces(srcBody(row)).find(q => q.o === o && (q.t === "range" || q.t === "point"));
  if (!p) return;
  if ($("selbar").contains(document.activeElement)) document.activeElement.blur();
  closeSelbar(true);
  selTarget = { row, start: p.o, end: p.o + p.len };
  selbar.textContent = "";
  selbar.className = "asking picker";
  // Around the label and its words together, so the window covers neither.
  const a = mark.getBoundingClientRect(), w = holder.getBoundingClientRect();
  selbar.anchor = { left: w.left, right: w.right, top: Math.min(a.top, w.top), bottom: Math.max(a.bottom, w.bottom) };
  // Opened from the line as it is shown: closed, it goes back to being shown.
  const back = { onCancel: () => closeSelbar() };
  if (p.t === "point") {
    const put = w => { closeSelbar(true); selTarget = { row, start: p.o, end: p.o + p.len }; editSel((a, x, b) => [`${a}(${escWords(w)})${b}`, 0], true); };
    candidatePicker(selbar, "sound", T`音「${p.w}」を変更`, c => pickStay(row, p.o, (a, x, b) => [`${a}(${escWords(c.label)})${b}`, 0], c),
      () => editSel((a, x, b) => [a + b, 0], true), p.w, { ...back, onFree: put });
  } else {
    const put = w => { closeSelbar(true); selTarget = { row, start: p.o, end: p.o + p.len }; editSel((a, x, b) => [`${a}[${p.text}](${escWords(w)})${b}`, 0], true); };
    candidatePicker(selbar, "acting", T`「${plainWords(p.text)}」の演技を変更`, c => pickStay(row, p.o, (a, x, b) => [`${a}[${p.text}](${escWords(c.label)})${b}`, 0], c),
      () => editSel((a, x, b) => [a + p.text + b, 0], true), p.acting, { ...back, onFree: put });
  }
}
// The acting off, the words kept where they were.
function dropActing(row, g) {
  const p = pieces(srcBody(row)).find(q => q.t === "range" && q.o === Number(g.dataset.o));
  if (!p) return;
  closeSelbar(true);
  selTarget = { row, start: p.o, end: p.o + p.len };
  editSel((a, x, b) => [a + p.text + b, a.length], !row.el.contains(document.activeElement));
  hideEdges();
}
function askActing() {
  const t = selTarget;
  const whole = srcBody(t.row);
  if (t.start === 0 && t.end >= whole.trimEnd().length) {
    if (t.row.dirty) commitRow(t.row);
    lineActingPicker(t.row, t.rect || t.row.el.querySelector(".text").getBoundingClientRect());
    return;
  }
  selbar.textContent = "";
  selbar.className = "asking picker";
  markSelection(t);
  candidatePicker(selbar, "acting", T`「${plainWords(srcBody(t.row).slice(t.start, t.end))}」の演技`, c =>
    pickStay(t.row, t.start, (a, x, b) => [`${a}[${x}](${escWords(c.label)})${b}`, 0], c));
}
// A reading pressed over its characters: the same window, to write another one or take it off.
function openReading(row, rb) {
  const text = row.el.querySelector(".text");
  if ($("selbar").contains(document.activeElement)) document.activeElement.blur();
  closeSelbar(true);
  const o = Number(rb.dataset.o);
  selTarget = { row, start: o, end: o + Number(rb.dataset.len), rect: rb.getBoundingClientRect() };
  const base = rb.querySelector(".rbb").textContent;
  selbar.textContent = "";
  selbar.className = "asking";
  const head = el("div", "cap");
  head.innerHTML = `<span>${T`「${esc(base)}」の読み`}</span>`;
  const inp = el("input");
  inp.value = rb.dataset.y;
  inp.placeholder = T`空にすると読みを外します`;
  const put = y => {
    editSel((a, x, b) => [`${a}${y ? `[${escWords(base)} =${escWords(y)}]` : escWords(base)}${b}`, 0], true);
  };
  const line = el("div", "pk-top");
  const x = el("button", "pk-remove");
  x.innerHTML = svg("trash");
  x.title = T`この読みを外す`;
  x.onmousedown = e => e.preventDefault();
  x.onclick = () => put("");
  line.append(inp, x);
  selbar.append(head, line);
  withOk(inp, () => put(inp.value.trim()), T`この読みにする`);
  const r = rb.getBoundingClientRect();
  selbar.anchor = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  selbar.hidden = false;
  placeSelbar();
  inp.focus();
  inp.select();
  inp.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); closeSelbar(); }
  });
  void text;
}
function askReading() {
  const t = selTarget;
  const word = plainWords(srcBody(t.row).slice(t.start, t.end));
  selbar.textContent = "";
  selbar.className = "asking";
  markSelection(t);
  const head = el("div", "cap");
  head.innerHTML = `<span>${T`「${esc(word)}」の読み`}</span>`;
  const inp = el("input");
  inp.placeholder = T`ひらがなで`;
  selbar.append(head, inp);
  // The Enter is the window's: it must not reach the line (it would split it after the reading).
  withOk(inp, () => {
    const y = inp.value.trim();
    if (!y) return;
    editSel((a, x, b) => [`${a}[${x} =${escWords(y)}]${b}`, (`${a}[${x} =${escWords(y)}]`).length]);
  }, T`この読みを入れる`);
  placeSelbar();
  inp.focus();
  inp.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); backToLine(); }
  });
}

// ---------- the ends of an acting, dragged ----------
// The range the caret is in is shown a little deeper, with a thin grip at each end. Only then: not
// on hover. Dragged, the range takes in or gives up words; it does not cross another acting or a
// point, and a reading goes with its characters. What is typed while a range is deep goes into it;
// → at its end steps out of it, and the depth goes.
const edges = [el("div", "edge"), el("div", "edge")];
edges.forEach((g, k) => { g.dataset.side = k ? "end" : "start"; g.hidden = true; document.body.appendChild(g); });
let edgeOf = null, edgeDrag = false;
function showEdges(g) {
  edgeOf = g;
  const rs = [...g.getClientRects()].filter(r => r.width > 0);
  if (!rs.length) return;
  const a = rs[0], b = rs[rs.length - 1];
  const c = state && state.acting && state.acting.acting[g.dataset.acting];
  const tone = c ? groupColor(c.group)[1] : "#666";
  for (const [x, r, k] of [[edges[0], a, 0], [edges[1], b, 1]]) {
    x.hidden = false;
    // Hung just under the line, so the words stay free to click and the grip is not on them.
    x.style.left = `${(k ? r.right : r.left) - 12}px`;
    x.style.top = `${r.bottom - 6}px`;
    x.style.setProperty("--tone", tone);
  }
}
function hideEdges() { if (!edgeDrag) { edges.forEach(x => (x.hidden = true)); edgeOf = null; } }
let edgeHover = null;
function paintActive() {
  if (edgeDrag) return;
  const g = edgeHover;
  document.querySelectorAll(".rg.on").forEach(x => { if (x !== g) x.classList.remove("on"); });
  if (g) { g.classList.add("on"); showEdges(g); } else hideEdges();
}
// The selection changes many times in a frame while a hand drags or types; what it starts (the
// window for chosen words, the deep range and its grips) is done once, at the frame.
let selFrame = 0;
document.addEventListener("selectionchange", () => {
  if (selFrame) return;
  selFrame = requestAnimationFrame(() => {
    selFrame = 0;
    onSelection();
    paintActive();
  });
});
editor.addEventListener("scroll", () => { if (edgeOf) showEdges(edgeOf); }, true);
// The hand over a range: its grips come at once. They go at once too, as soon as the hand is out of
// the range with a margin around it (wide enough to reach the grips hung under its ends): no waiting.
const EDGE_PAD = 20;
editor.addEventListener("mouseover", e => {
  const g = !edgeDrag && e.target.closest && e.target.closest(".text[data-rendered] .rg:not(.pend)");
  if (!g || edgeHover === g) return;
  edgeHover = g;
  showEdges(g);
});
document.addEventListener("mousemove", e => {
  if (!edgeHover || edgeDrag) return;
  if (edges.some(x => !x.hidden && x.contains(e.target))) return;
  const near = edgeHover.isConnected && [...edgeHover.getClientRects()].some(r =>
    e.clientX >= r.left - EDGE_PAD && e.clientX <= r.right + EDGE_PAD && e.clientY >= r.top - EDGE_PAD - 18 && e.clientY <= r.bottom + EDGE_PAD + 12);
  if (near) return;
  edgeHover = null;
  paintActive();
}, { passive: true });
// A place in the line as the script has it, counted as if the range p had no marks: the same count
// whatever the range spans, so it can be compared while the range is being moved.
function flatPlace(p, x) {
  const wEnd = p.to + p.wl, end = p.o + p.len;
  return x <= p.o ? x : x < p.to ? p.o : x <= wEnd ? x - 1 : x < end ? wEnd - 1 : x - (end - wEnd) - 1;
}
// Where the range would be with one end at the place f (counted as flatPlace counts).
function moveEdge(body, p, side, f) {
  const wEnd = p.to + p.wl, end = p.o + p.len, marks = end - wEnd + 1;
  const flat = body.slice(0, p.o) + body.slice(p.to, wEnd) + body.slice(end);
  let a = p.o, b = wEnd - 1;
  let lo = headLen(body), hi = flat.length;
  for (const q of pieces(body)) {
    if (q.t === "text" || q.t === "reading" || q.o === p.o) continue;
    if (q.o < p.o) lo = Math.max(lo, q.o + q.len);
    else hi = Math.min(hi, q.o - marks);
  }
  if (side === "start") a = Math.max(lo, Math.min(f, b - 1)); else b = Math.min(hi, Math.max(f, a + 1));
  // A reading goes with its characters; an escape is not cut.
  for (const r of pieces(flat)) {
    if (r.t !== "reading") continue;
    const ma = r.o, mb = ma + r.len;
    if (a > ma && a < mb) a = ma;
    if (b > ma && b < mb) b = mb;
  }
  if (flat[a - 1] === "\\" && isEsc(flat[a])) a--;
  if (flat[b - 1] === "\\" && isEsc(flat[b])) b++;
  if (blank(flat, a, b)) return body;
  return flat.slice(0, a) + "[" + flat.slice(a, b) + body.slice(wEnd, end) + flat.slice(b);
}
// The grip holds the pointer while it is dragged: the cursor stays ew-resize over everything and
// nothing under the pointer is hovered, so the page is not styled again at each move or at the press
// and the release (a class on the body did that, for every element on the page).
edges.forEach(x => x.addEventListener("mousedown", e => { e.preventDefault(); e.stopPropagation(); }));
edges.forEach(x => x.addEventListener("pointerdown", e => {
  if (e.button !== 0 || !edgeOf) return;
  e.stopPropagation();
  const side = x.dataset.side;
  let g = edgeOf;
  // The line may have been drawn again since the grips were put out (a save comes back and paints
  // it): the range is then the one now just over the grip.
  if (!g.isConnected) {
    const r = x.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + 8 + (side === "end" ? -3 : 3), r.top - 6);
    g = hit && hit.closest(".text[data-rendered] .rg");
    if (!g) return;
    edgeOf = g;
  }
  const row = rows.find(r => r.el.contains(g));
  if (!row) return;
  const text = row.el.querySelector(".text");
  const body = srcBody(row);
  const p = pieces(body).find(q => q.t === "range" && q.o === Number(g.dataset.o));
  if (!p) return;
  edgeDrag = true;
  x.classList.add("held");
  let next = body;
  let now = p;
  const marksOf = b => pieces(b).filter(q => q.t === "range" || q.t === "point");
  const nth = marksOf(body).findIndex(q => q.o === p.o);
  // The grip hangs under the line: the place is read on the line itself, not in the gap below it.
  const tr = text.getBoundingClientRect();
  const dy = e.clientY - (g.getClientRects()[side === "end" ? g.getClientRects().length - 1 : 0].top + 13);
  const move = ev => {
    const y = Math.min(tr.bottom - 6, Math.max(tr.top + 6, ev.clientY - dy));
    // Off the words to the left or right of their line: the line's first or last letter.
    const all = document.createRange();
    all.selectNodeContents(text);
    const rs = [...all.getClientRects()].filter(r => r.width > 0);
    if (!rs.length) return;
    const on = rs.filter(r => y >= r.top && y <= r.bottom);
    const line = on.length ? on : rs.filter(r => r.bottom >= rs[rs.length - 1].top);
    const ln = { left: Math.min(...line.map(r => r.left)), right: Math.max(...line.map(r => r.right)) };
    const first = line.includes(rs[0]), last = line.includes(rs[rs.length - 1]);
    let s;
    if (ev.clientX <= ln.left && first) s = headLen(next);
    else if (ev.clientX >= ln.right && last) s = next.length;
    else {
      s = hitAt(text, Math.min(ln.right - 1, Math.max(ln.left + 1, ev.clientX)), y, null);
    }
    // s is a place in the line as it is drawn now, with the range where the drag has put it so far.
    const n = moveEdge(body, p, side, flatPlace(now, s));
    if (n === next) return;
    next = n;
    // The range keeps its place among the marks of the line: the drag stops at its neighbours.
    now = marksOf(next)[nth] || now;
    drawLine(text, next, row);
    fitLabels(text);
    const ng = [...text.querySelectorAll(".rg")].find(y => Number(y.dataset.o) === now.o);
    if (ng) { ng.classList.add("on"); showEdges(ng); }
  };
  hold(e, { still: true, slack: 1, move,
    done: () => {
      edgeDrag = false;
      x.classList.remove("held");
      edgeHover = null;
      hideEdges();
    },
    drop: () => {
      if (next === body) return;
      setBody(row, next);
      commitRow(row);
      paintActive();
      return saving;
    },
    lost: () => { if (next !== body) drawLine(text, body, row); } });
}));

// ---------- the timeline: its time, its view, the part played, and its drags ----------
// Pixels per second: the ends of the timeline's scrollbar, or the wheel with Ctrl over the lanes.
// Kept in this browser. 4 to 256.
let PPS = Math.min(256, Math.max(4, Number(localStorage.getItem("cue.pps")) || 25));
// Zoomed so that the time t stands x px from the left of the view. Not while a clip is in the hand.
function zoom(pps, t, x) {
  if (holding) return;
  PPS = Math.min(256, Math.max(4, pps));
  localStorage.setItem("cue.pps", String(Math.round(PPS * 100) / 100));
  timelineKey = "";
  paintTimeline();
  $("tl-scroll").scrollLeft = Math.max(0, t * PPS - x);
  paintZoomBar();
}
// Around a time that stays where it is on the screen (the playhead, or where the hand is).
const zoomTo = (pps, about) => zoom(pps, about, about * PPS - $("tl-scroll").scrollLeft);
// The thumb: as wide as the part in view, where that part is. The bar spans the lanes only.
function paintZoomBar() {
  const sc = $("tl-scroll"), bar = $("tl-bar"), th = $("tl-thumb");
  if (!sc.clientWidth) return;
  const tr = $("timeline").getBoundingClientRect(), sr = sc.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle($("timeline")).paddingLeft), lead = parseFloat(getComputedStyle($("tl-canvas")).marginLeft);
  bar.style.marginLeft = `${sr.left - tr.left - pad + lead}px`;   // from where 0s stands
  bar.style.marginRight = `${tr.right - sr.right - pad}px`;
  const cw = $("tl-canvas").offsetWidth, vis = sc.clientWidth, bw = bar.clientWidth;
  const w = Math.min(bw, Math.max(28, vis / cw * bw));
  const room = cw - vis;
  th.style.width = `${w}px`;
  th.style.left = `${room > 0 ? sc.scrollLeft / room * (bw - w) : 0}px`;
  $("tl-zs").style.setProperty("--v", String(Math.log(PPS / 4) / Math.log(64)));
}
// The slider and the magnifiers beside it: zoomed about the playhead while it is in view, else
// about the middle of the view.
{
  const zs = $("tl-zs");
  const about = () => {
    const sc = $("tl-scroll"), x = tlTime * PPS - sc.scrollLeft;
    return x >= 0 && x <= sc.clientWidth ? tlTime : (sc.scrollLeft + sc.clientWidth / 2) / PPS;
  };
  const at = ev => { const r = zs.getBoundingClientRect(); return Math.min(1, Math.max(0, (ev.clientX - r.left - 6) / (r.width - 12))); };
  zs.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    zs.classList.add("held");
    const t = about();
    hold(e, { slack: 0, move: ev => zoomTo(4 * Math.pow(64, at(ev)), t), done: () => zs.classList.remove("held") });
  });
  $("tl-zin").onclick = () => zoomTo(PPS * 1.5, about());
  $("tl-zout").onclick = () => zoomTo(PPS / 1.5, about());
}
// How loud everything plays here, apart from each clip's level: heard only, not written out.
// Squared, so the slider moves evenly to the ear.
let hearVol = Math.min(1, Math.max(0, parseFloat(localStorage.getItem("cue.vol") ?? "1") || 0));
const hearLevel = () => hearVol * hearVol;
audio.volume = hearLevel();
// It waits behind its button: resting on it raises an upright slider over it, gone when the hand
// leaves the two (not while the knob is held). A press on the button silences, and again brings back
// the level there was. The icon has two waves, one below half, a cross at 0.
// The timeline's button and the persona page's are the same one in two places.
{
  const btns = [$("tl-master"), $("p-vol")];
  let box = null, held = false, timer = null;
  let back = parseFloat(localStorage.getItem("cue.vol.back")) || hearVol || 1;   // the level before 0
  const stay = () => { clearTimeout(timer); if (box) box.classList.remove("out"); };
  const later = (f, ms) => { stay(); timer = setTimeout(f, ms); };
  const leave = () => later(() => {
    if (!box || held) return;
    box.classList.add("out");
    timer = setTimeout(() => box.remove(), 180);
  }, 200);
  const show = () => {
    const name = hearVol === 0 ? "vol-x" : hearVol < 0.5 ? "vol-1" : "vol", pc = `${Math.round(hearVol * 100)}%`;
    for (const btn of btns) btn.querySelector("use").setAttribute("href", `#i-${name}`);
    for (const btn of btns) btn.setAttribute("aria-label", hearVol === 0 ? T`再生音量、消音中。クリックで解除` : T`再生音量 ${pc}。クリックで消音`);
    if (box) { box.querySelector(".slider").style.setProperty("--v", String(hearVol)); box.querySelector(".n").textContent = pc; }
    audio.volume = hearLevel();
    if (scene && scene.master) scene.master.gain.value = MUTED ? 0 : hearLevel();
  };
  const keep = () => {
    if (hearVol > 0) { back = hearVol; localStorage.setItem("cue.vol.back", String(back)); }
    localStorage.setItem("cue.vol", String(Math.round(hearVol * 1000) / 1000));
  };
  show();
  const open = btn => {
    stay();
    if (box && box.isConnected) return;
    const ms = el("div", "slider up");
    ms.setAttribute("role", "slider");
    ms.setAttribute("aria-label", T`再生音量`);
    ms.setAttribute("aria-orientation", "vertical");
    ms.innerHTML = '<i class="track"></i><i class="knob"></i>';
    const n = el("span", "n");
    showMenu(btn.getBoundingClientRect(), menu => { box = menu; box.classList.add("vol"); box.append(n, ms); show(); }, { side: btn.id === "p-vol" ? "below" : "above", align: "center", gap: 6 });
    const at = ev => { const r = ms.getBoundingClientRect(); return Math.min(1, Math.max(0, (r.bottom - 6 - ev.clientY) / (r.height - 12))); };
    ms.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      e.preventDefault();
      try { ms.setPointerCapture(e.pointerId); } catch {}
      held = true;
      ms.classList.add("held");
      const to = ev => { hearVol = at(ev); show(); };
      to(e);
      ms.addEventListener("pointermove", to);
      ms.addEventListener("lostpointercapture", () => {
        ms.removeEventListener("pointermove", to);
        ms.classList.remove("held");
        held = false;
        keep();
        if (!box.matches(":hover")) leave();
      }, { once: true });
    });
    box.addEventListener("mouseenter", stay);
    box.addEventListener("mouseleave", leave);
  };
  for (const btn of btns) {
    btn.onclick = () => { open(btn); keep(); hearVol = hearVol > 0 ? 0 : back; show(); keep(); };
    // Another window open is not shut by a hand passing over.
    btn.addEventListener("mouseenter", () => later(() => { if (!floating()) open(btn); }, box && box.isConnected ? 0 : 120));
    btn.addEventListener("mouseleave", leave);
  }
}
{
  const bar = $("tl-bar"), th = $("tl-thumb");
  // The part in view, from a to b seconds, fills the lanes.
  const showSpan = (a, b) => zoom($("tl-scroll").clientWidth / Math.max(0.05, b - a), a, 0);
  bar.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const sc = $("tl-scroll");
    tlHandMoved = true;
    const bw = bar.clientWidth, cw = $("tl-canvas").offsetWidth, vis = sc.clientWidth;
    const D = cw / PPS;
    if (!th.contains(e.target)) {
      // Pressed beside the thumb: the view centres there.
      const x = e.clientX - bar.getBoundingClientRect().left;
      sc.scrollLeft = x / bw * cw - vis / 2;
      return;
    }
    const which = e.target.classList.contains("l") ? "l" : e.target.classList.contains("r") ? "r" : "m";
    const a0 = sc.scrollLeft / PPS, b0 = (sc.scrollLeft + vis) / PPS;
    th.classList.add("held");
    hold(e, { slack: 0, done: () => th.classList.remove("held"), move: (ev, dx) => {
      const dt = dx / bw * D;
      if (which === "m") sc.scrollLeft = (a0 + dt) * PPS;
      else if (which === "l") showSpan(Math.max(0, Math.min(b0 - 0.2, a0 + dt)), b0);
      else showSpan(a0, Math.max(a0 + 0.2, b0 + dt));
    } });
  });
  $("tl-scroll").addEventListener("scroll", paintZoomBar, { passive: true });
  addEventListener("resize", paintZoomBar);
}
// The step between two marked seconds: wide enough that the figures do not touch.
function tickStep() {
  for (const s of [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]) if (s * PPS >= 56) return s;
  return 600;
}
const tickLabel = t => t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}` : `${t}s`;
let tlTime = 0;               // the playhead, in seconds
// IN and OUT: the part played, kept for each script. Either may be unset (null). Loop: played again
// and again from IN while on.
let inoutFor = null;
// IN and OUT: a stretch that playing keeps to. Set where the playhead stands with the IN and OUT
// buttons (on a long timeline, go there and press), then fine-tuned by dragging their marks on the
// ruler. × takes them away. Kept for each script in this browser.
let tlIn = null, tlOut = null, tlLoop = localStorage.getItem("cue.loop") === "1";
const inoutKey = () => state ? `cue.inout:${state.path}` : null;
const areaIn = () => tlIn;
const areaOut = () => tlOut;
const tlEnd = () => Math.max(1, ...tlItems.map(x => x.end), ...TL().sounds.map(s => s.start + s.len));
function loadInOut() {
  const k = inoutKey();
  let v = null;
  try { v = k && JSON.parse(localStorage.getItem(k) || "null"); } catch {}
  if (v && !Array.isArray(v)) v = v.on ? [v.a, v.b] : null;
  tlIn = v && v[0] != null ? v[0] : null;
  tlOut = v && v[1] != null ? v[1] : null;
}
function saveInOut() {
  const k = inoutKey();
  if (!k) return;
  if (tlIn === null && tlOut === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify([tlIn, tlOut]));
  paintInOut();
  hearChange();
}
function paintInOut() {
  const set = tlIn !== null || tlOut !== null;
  $("tl-in").classList.toggle("on", tlIn !== null);
  $("tl-out").classList.toggle("on", tlOut !== null);
  $("tl-in").dataset.tip = tlIn !== null ? T`IN ${fmt(tlIn)} · 今の位置に (I)` : T`今の位置を IN にする (I)`;
  $("tl-out").dataset.tip = tlOut !== null ? T`OUT ${fmt(tlOut)} · 今の位置に (O)` : T`今の位置を OUT にする (O)`;
  $("tl-inout-x").toggleAttribute("aria-disabled", !set);
  $("tl-inout-x").dataset.tip = set ? T`IN と OUT を外す` : T`IN と OUT は設定されていません`;
  const lp = $("tl-loop");
  lp.querySelector("use").setAttribute("href", tlLoop ? "#i-repeat" : "#i-repeat-off");
  lp.setAttribute("aria-checked", tlLoop ? "true" : "false");
  lp.dataset.tip = tlLoop ? T`くり返し：オン` : T`くり返し：オフ`;
  const band = $("tl-range");
  band.hidden = !set;
  band.classList.toggle("no-in", tlIn === null);
  band.classList.toggle("no-out", tlOut === null);
  const a = tlIn ?? 0, b = tlOut ?? tlEnd();
  band.style.left = `${a * PPS}px`;
  band.style.width = `${Math.max(2, (b - a) * PPS)}px`;
}
const cents = t => Math.round(t * 100) / 100;
// The stretch between IN and OUT, held on the ruler and dragged: both move together, the start
// catching on the playhead and the clips' ends. Let go without moving, the playhead goes there.
$("tl-range").querySelector(".wa-bar").addEventListener("pointerdown", e => {
  if (e.button !== 0) return;
  e.stopPropagation();
  const grab = e.currentTarget, a0 = tlIn ?? 0, b0 = tlOut ?? tlEnd(), was = [tlIn, tlOut];
  hold(e, { still: true,
    move: (ev, dx) => {
      grab.classList.add("moving");
      const d = dx / PPS, a1 = snapTime(a0 + d, new Set()), b1 = snapTime(b0 + d, new Set());
      const a = Math.max(0, cents(Math.abs(b1 - b0 - d) < Math.abs(a1 - a0 - d) ? b1 - (b0 - a0) : a1));
      tlIn = a; tlOut = cents(a + b0 - a0);
      paintInOut();
      badge(ev, T`${fmt(tlIn)} 〜 ${fmt(tlOut)}`);
    },
    done: () => { grab.classList.remove("moving"); badge(null); },
    drop: () => { saveInOut(); },
    press: ev => { if (scene) stopAll(); tlTime = timeAt(ev); paintPlayhead(); },
    lost: () => { [tlIn, tlOut] = was; },
  });
});
// An end of it dragged along the ruler; it catches on the playhead and the clips' ends.
for (const side of ["l", "r"]) $("tl-range").querySelector(`.wa-h.${side}`).addEventListener("pointerdown", e => {
  if (e.button !== 0) return;
  e.stopPropagation();
  const t0 = side === "l" ? tlIn ?? 0 : tlOut ?? tlEnd(), was = [tlIn, tlOut];
  hold(e, { still: true, slack: 0,
    move: (ev, dx) => {
      const t = cents(Math.max(0, snapTime(t0 + dx / PPS, new Set())));
      if (side === "l") tlIn = Math.min(t, (tlOut ?? tlEnd()) - 0.1); else tlOut = Math.max(t, (tlIn ?? 0) + 0.1);
      paintInOut();
      badge(ev, `${side === "l" ? "IN" : "OUT"} ${fmt(side === "l" ? tlIn : tlOut)}`);
    },
    done: () => badge(null),
    drop: () => { saveInOut(); },
    lost: () => { [tlIn, tlOut] = was; },
  });
});
$("tl-in").onclick = () => { const t = scene ? sceneTime() : tlTime; tlIn = cents(t); if (tlOut !== null && tlOut <= tlIn) tlOut = null; saveInOut(); };
$("tl-out").onclick = () => { const t = scene ? sceneTime() : tlTime; tlOut = cents(t); if (tlIn !== null && tlIn >= tlOut) tlIn = null; saveInOut(); };
$("tl-inout-x").onclick = () => { if (tlIn === null && tlOut === null) return; tlIn = tlOut = null; saveInOut(); };
$("tl-loop").onclick = () => { tlLoop = !tlLoop; localStorage.setItem("cue.loop", tlLoop ? "1" : "0"); paintInOut(); };
$("tl-stop").onclick = () => { stopAll(); tlTime = areaIn() ?? 0; paintPlayhead(); };
const fmt = s => {
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${String(m).padStart(2, "0")}:${r.toFixed(1).padStart(4, "0")}`;
};
const LV_MIN = -24, LV_MAX = 12;
// ---------- the figure beside the hand while dragging ----------
// Floats over everything, so nothing else moves while it changes.
const badgeEl = el("div", "badge");
badgeEl.id = "badge";
badgeEl.hidden = true;
document.body.appendChild(badgeEl);
function badge(ev, text) {
  if (!ev) { badgeEl.hidden = true; return; }
  badgeEl.textContent = text;
  badgeEl.hidden = false;
  const w = badgeEl.offsetWidth;
  badgeEl.style.left = `${Math.min(innerWidth - w - 6, ev.clientX + 14)}px`;
  badgeEl.style.top = `${Math.max(6, ev.clientY - 30)}px`;
}
// A value: dragged sideways it changes (Shift: finer), let go without moving it takes typing.
function numField(o, onInput, onCommit) {
  const f = el("span", "fld");
  f.dataset.k = o.k;
  // The number sits over an unseen copy of its widest form ("-24.0", "+12.0"), right-aligned,
  // so the field keeps one width whatever it shows, typed into or not.
  const v = el("span", "fld-v"), u = el("span", "fld-u", o.unit), n = el("span", "fld-n");
  const sign = o.unit === "dB";
  const text = x => `${sign && x > 0 ? "+" : ""}${(x || 0).toFixed(o.dec)}`;
  n.append(...[o.min, o.max].map(x => el("span", "fld-w", text(x))), v);
  f.append(n, u);
  let value = o.value;
  const clamp = x => Math.min(o.max, Math.max(o.min, x));
  const round = x => Number(x.toFixed(o.dec));
  f._show = x => { value = x; v.textContent = text(x); };
  f._show(value);
  if (o.off) return f;
  f.addEventListener("pointerdown", e => {
    if (e.button !== 0 || f.classList.contains("editing")) return;
    const v0 = value;
    hold(e, {
      move: (ev, dx) => {
        f.classList.add("dragging");
        const per = o.slider ? o.step / 2 : o.step;
        f._show(clamp(Math.round((v0 + dx * per * (ev.shiftKey ? 0.1 : 1)) / (o.step / 10)) * (o.step / 10)));
        onInput(value);
      },
      done: () => f.classList.remove("dragging"),
      drop: () => { if (value !== v0) onCommit(value); },
      press: () => edit(),
      lost: () => { f._show(v0); onInput(v0); },
    });
  });
  const edit = () => {
    const v0 = value;
    const inp = el("input", "fld-in");
    inp.value = v.textContent;
    f.classList.add("editing");
    v.replaceWith(inp);
    inp.focus(); inp.select();
    let done = false;
    const finish = keep => {
      if (done) return;
      done = true;
      inp.replaceWith(v);
      f.classList.remove("editing");
      const x = Number(String(inp.value).replace(/[^\d.+\-]/g, ""));
      if (keep && Number.isFinite(x) && inp.value.trim() !== "") {
        const c = round(clamp(x));
        f._show(c);
        if (c !== v0) { onInput(c); onCommit(c); }
      } else f._show(v0);
    };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") finish(true); else if (e.key === "Escape") finish(false); };
    inp.onblur = () => finish(true);
  };
  return f;
}
// ---------- the playhead ----------
// Moved with a transform, so a frame of playing costs no layout.
let clockAt = 0;
function paintPlayhead() {
  $("playhead").style.transform = `translateX(${tlTime * PPS}px)`;
  followPlayhead();
  // The figures are written four times a second while playing: writing text asks for layout, and a
  // frame of playing should not.
  const t = performance.now();
  if (!ticking || t - clockAt >= 250) {
    clockAt = t;
    const now = fmt(tlTime);
    if ($("tl-now").textContent !== now) $("tl-now").textContent = now;
    const shown = state && state.video ? now : "";
    if ($("tv-time").textContent !== shown) $("tv-time").textContent = shown;
  }
  syncVideo();
}
// While playing, the view goes on with the playhead when it nears the right edge, until moved by hand.
let tlHandMoved = false;
function followPlayhead() {
  if (!scene || tlHandMoved || holding) return;
  const sc = $("tl-scroll"), x = tlTime * PPS;
  if (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft) sc.scrollLeft = x - 40;
}
// The time under the hand.
const timeAt = ev => Math.max(0, (ev.clientX - $("tl-canvas").getBoundingClientRect().left) / PPS);
// The row of seconds: pressed and dragged, the playhead goes with the hand.
$("tl-scroll").addEventListener("pointerdown", e => {
  if (e.button !== 0 || e.target.closest(".clip, .wa-h, .wa-bar")) return;
  if (e.clientY - $("tl-canvas").getBoundingClientRect().top > 38) return;
  if (scene) stopAll();
  hold(e, { slack: 0, move: ev => { tlTime = timeAt(ev); paintPlayhead(); } });
});

// ---------- moving about ----------
// The wheel with Ctrl (or a pinch): zoomed about where the hand is. The wheel alone: sideways, unless
// the lanes are taller than the timeline, when it goes up and down as a page does (with Shift,
// sideways). The middle button held: the view is taken by the hand.
$("tl-scroll").addEventListener("wheel", e => {
  const sc = $("tl-scroll");
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    tlHandMoved = true;
    zoomTo(PPS * Math.exp(-e.deltaY * 0.002), timeAt(e));
    return;
  }
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { tlHandMoved = true; return; }
  const body = $("tl-lanes");
  if (!e.shiftKey && body.scrollHeight > body.clientHeight + 1) return;
  e.preventDefault();
  sc.scrollLeft += e.deltaY;
  tlHandMoved = true;
}, { passive: false });
$("tl-scroll").addEventListener("pointerdown", e => {
  if (e.button !== 1) return;
  const sc = $("tl-scroll"), body = $("tl-lanes"), l0 = sc.scrollLeft, t0 = body.scrollTop;
  document.body.style.cursor = "grabbing";
  hold(e, { slack: 0,
    move: (ev, dx, dy) => { sc.scrollLeft = l0 - dx; body.scrollTop = t0 - dy; tlHandMoved = true; },
    done: () => { document.body.style.cursor = ""; } });
});
// The middle button would otherwise start the browser's own scrolling.
$("tl-scroll").addEventListener("mousedown", e => { if (e.button === 1) e.preventDefault(); });

// ---------- the clips: where each line and sound stands, how they are drawn, and moved by hand ----------
let tlItems = [];             // [{key, i, start, dur, end, speaker, url, cls}]: the lines, as last drawn
function durOf(ls, body) {
  if (ls) {
    const all = [...ls.takes, ...(ls.old_takes || [])];
    const take = (ls.adopted && all.find(t => t && t.id === ls.adopted)) || ls.takes.find(Boolean);
    if (take && take.seconds) return { dur: take.seconds, url: take.url };
  }
  return { dur: 0.4 + [...plainWords(body)].length * 0.11, url: null };
}
// What the timeline holds besides the words: every line's entry (in dialogue order), the sounds
// that are not in the script, and the lanes' levels.
const TL = () => (state && state.timeline) || { lines: [], sounds: [], lanes: {} };
const dbf = x => Math.pow(10, (x || 0) / 20);
const laneOf = key => TL().lanes[key] || { gain: 0, mute: false, solo: false };
// A lane's level as a factor: silent when muted, or when another lane is soloed and it is not.
function laneLevel(key) {
  // One left soloed on a lane no longer there does not count.
  const solo = tlLanes.some(l => laneOf(l.key).solo);
  const l = laneOf(key);
  return l.mute || (solo && !l.solo) ? 0 : dbf(l.gain);
}
const lineGainOf = it => (it.dialogue != null && TL().lines[it.dialogue] && TL().lines[it.dialogue].gain) || 0;
const mediaUrl = f => `/media?f=${encodeURIComponent(f)}`;
// Chosen on the timeline: "l<row's id>" for a line (it keeps it wherever the line goes), "s<id>" for a sound.
let tlSel = new Set();
let tlLanes = [];             // [{key, name, speaker?, sound?}], top to bottom
const LANE_TOP = 40, LANE_H = 44, CLIP_H = 36, CLIP_IN = (LANE_H - CLIP_H) / 2;
const laneY = key => LANE_TOP + tlLanes.findIndex(l => l.key === key) * LANE_H + CLIP_IN;

// Each line starts its gap after the end of the line above (the first, its gap from the start);
// a line held at a time starts there, and the lines after it go on from it. `over`: lines' gaps
// or times as they are being dragged, before they are saved (a Map, line's key → {gap} or {at}).
function layoutTimeline(over) {
  const items = [];
  let end = null;
  rows.forEach((row, i) => {
    const p = parseRaw(row.raw);
    if (p.kind !== "dialogue" || !plainWords(p.body)) return;
    const ls = lineState(i);
    const { dur, url } = durOf(ls, p.body);
    const def = 0;
    let gap = ls && ls.gap != null ? ls.gap : def;
    let at = ls && ls.at != null ? ls.at : null;
    const o = over && over.get(`l${row.id}`);
    if (o) { if (at !== null) at = o.at ?? at; else gap = o.gap ?? gap; }
    const start = at !== null ? at : end === null ? Math.max(0, gap) : Math.max(0, end + gap);
    // A held line that starts before the line above ends: shown, not moved.
    const overlap = at !== null && end !== null && at < end - 0.01;
    const cls = url ? "" : ls && ls.generating ? "busy" : "pending";
    items.push({ key: `l${row.id}`, i, start, dur, end: start + dur, speaker: p.speaker, url, cls, gap, def, at, overlap, body: plainWords(p.body), dialogue: ls ? ls.dialogue : null });
    end = start + dur;
  });
  return items;
}

const rowOf = it => rows.find(r => `l${r.id}` === it.key);

// ---------- drawing ----------
// Every clip keeps its element from one drawing to the next: only what changed is written, so a take
// arriving for one line leaves the others, their waves and what the hand is on as they are.
const clipEls = new Map();    // key → its element, with where it stands: x, y, w in px
let timelineKey = "";         // what was last drawn; "" draws it all again
// A change of the script is on its way to be saved: the lines and what is known of them do not go
// together until the answer.
const unsaved = () => rows.some((r, i) => r.raw.trim() && !sameLine(i));
function paintTimeline() {
  // Nothing is drawn over what is in the hand; it is all drawn when the hand lets go.
  if (!state || $("view-script").hidden || holding || (timelineKey && unsaved())) return;
  const items = layoutTimeline(), tl = TL(), sc = $("tl-scroll");
  const scenes = [];
  let heading = null;
  rows.forEach((row, i) => {
    const p = parseRaw(row.raw);
    if (p.kind === "heading") heading = p.body;
    const it = heading !== null && items.find(x => x.i === i);
    if (it) { scenes.push([it.key, heading]); heading = null; }
  });
  const key = JSON.stringify([items, scenes, state.personas, tl.sounds, tl.lanes, tl.lines.map(l => l.gain || 0), [...tlSel], sc.clientWidth, PPS, isDark()]);
  if (key === timelineKey) { paintPlayhead(); paintZoomBar(); return; }
  timelineKey = key;
  tlItems = items;
  const total = Math.max(0, ...items.map(x => x.end), ...tl.sounds.map(s => s.start + s.len));
  $("tl-total").textContent = `/ ${fmt(total)}`;
  // The speakers' lanes, then the sounds' lanes, as many as are used. A sound dropped under them
  // makes the next one.
  const nSound = Math.max(0, ...tl.sounds.map(s => s.lane + 1));
  tlLanes = [
    ...[...new Set(items.map(x => x.speaker))].map(s => ({ key: `@${s}`, name: s, speaker: s })),
    ...Array.from({ length: nSound }, (_, k) => ({ key: `s${k}`, name: T`音${k + 1}`, sound: k })),
  ];
  // Only when they change: a level may be being typed in one.
  redrawn($("tl-names"), [tlLanes, tl.lanes, state.personas, isDark()], () => tlLanes.map(laneName));
  const cv = $("tl-canvas");
  cv.style.width = `${Math.max(sc.clientWidth - parseFloat(getComputedStyle(cv).marginLeft), (total + 4) * PPS)}px`;
  cv.style.height = `${LANE_TOP + (tlLanes.length + 1) * LANE_H}px`;
  paintClips(scenes);
  // In the row under the lanes, where a dropped sound makes a new one.
  $("tl-drop-hint").style.top = `${LANE_TOP + tlLanes.length * LANE_H + CLIP_IN}px`;
  paintInOut();
  paintPlayhead();
  paintZoomBar();
  paintSelTools();
  applyLanes();
  hearChange();
}
// What is in `box` made again only when what it is made from changed.
function redrawn(box, from, make) {
  const key = JSON.stringify(from);
  if (box.madeFrom === key) return;
  box.madeFrom = key;
  const now = make();
  // Those kept in their places are not taken out and put back: the hand may be pressing one.
  if (now.length !== box.children.length || now.some((n, i) => n !== box.children[i])) box.replaceChildren(...now);
}
function paintClips(scenes) {
  const box = $("tl-clips"), sounds = TL().sounds;
  const now = new Set([...tlItems.map(x => x.key), ...sounds.map(s => `s${s.id}`)]);
  for (const [k, c] of clipEls) if (!now.has(k)) { c.remove(); clipEls.delete(k); }
  let at = box.firstChild;
  const clip = (key, make) => {
    let c = clipEls.get(key);
    if (!c) clipEls.set(key, c = make());
    if (c === at) at = at.nextSibling; else box.insertBefore(c, at);
    return c;
  };
  const css = getComputedStyle(document.documentElement), ink = v => css.getPropertyValue(v).trim();
  const cls = (c, ...on) => { c.className = ["clip", ...on.filter(Boolean)].join(" "); };
  for (const it of tlItems) {
    const c = clip(it.key, lineClip);
    const [bg, fg] = colorOf(it.speaker);
    c.it = it;
    cls(c, it.cls, it.at !== null && "pinned", it.overlap && "overlap", tlSel.has(it.key) && "sel", laneLevel(`@${it.speaker}`) === 0 && "silent");
    c.style.background = bg;
    c.style.color = fg;
    c.lastChild.textContent = it.body;
    // Said only when something is off.
    c.title = it.overlap ? T`前のセリフと重なっています` : it.url ? "" : T`音声がまだないため、長さは目安です`;
    c.wave = it.url && { url: it.url, from: 0, len: it.dur, gain: lineGainOf(it), ink: it.overlap ? ink("--orange") : fg };
    putClip(c, it.start * PPS, Math.max(14, it.dur * PPS - 2), laneY(`@${it.speaker}`));
  }
  for (const s of sounds) {
    const c = clip(`s${s.id}`, soundClip);
    c.s = s;
    cls(c, "snd", tlSel.has(`s${s.id}`) && "sel", laneLevel(`s${s.lane}`) === 0 && "silent");
    c.querySelector(".clip-t").textContent = s.name;
    c.ink = ink("--fg");
    placeSound(c, s);
  }
  // Scene names, where the scene's first line starts.
  $("tl-scenes").replaceChildren(...scenes.map(([key, name]) => {
    const lab = el("span", "tl-scene", name);
    lab.dataset.k = key;
    lab.style.left = `${clipEls.get(key).x}px`;
    return lab;
  }));
}
function lineClip() {
  const c = el("div");
  c.append(el("canvas", "wave"), el("span", "clip-t"));
  // Fixed at its time: its top left corner turned red (.pinned). Nothing to press on the clip (it
  // is fixed and let go from the bar, or with P), so a press on the clip is always a drag.
  c.addEventListener("pointerdown", e => dragClip(e, c.it, c));
  return c;
}
function soundClip() {
  const c = el("div");
  c.append(el("canvas", "wave"), el("span", "clip-t"), ...["fade in", "fade out", "cut l", "cut r", "fh in", "fh out"].map(k => el("i", k)));
  c.addEventListener("pointerdown", e => dragSound(e, c.s, c));
  for (const [k, f] of [["in", "fade_in"], ["out", "fade_out"]]) {
    c.querySelector(`.fh.${k}`).addEventListener("dblclick", e => { e.stopPropagation(); if (c.s[f]) tlEdit(() => api("PATCH", `/api/sounds/${c.s.id}`, { [f]: 0 })); });
  }
  return c;
}
function putClip(c, x, w = c.w, y = c.y) {
  Object.assign(c, { x, w, y });
  c.style.left = `${x}px`;
  c.style.width = `${w}px`;
  c.style.top = `${y}px`;
  paintInView();
}
// A sound clip's box, its wave, its fades and the handles of the fades, where `s` says.
function placeSound(c, s) {
  c.wave = { url: mediaUrl(s.file), from: s.from, len: s.len, gain: s.gain || 0, ink: c.ink };
  putClip(c, s.start * PPS, Math.max(8, s.len * PPS), soundLaneY(s.lane) + CLIP_IN);
  c.querySelector(".fade.in").style.width = `${s.fade_in * PPS}px`;
  c.querySelector(".fade.out").style.width = `${s.fade_out * PPS}px`;
  c.querySelector(".fh.in").style.left = `${s.fade_in * PPS}px`;
  c.querySelector(".fh.out").style.right = `${s.fade_out * PPS}px`;
}
// The clips and scene names moved to where `items` puts them. `loose`: a clip that follows the hand
// alone (about to change places).
function placeClips(items, loose) {
  for (const x of items) {
    const c = clipEls.get(x.key);   // none yet for a line just put in
    if (c) putClip(c, (loose && loose.key === x.key ? loose.start : x.start) * PPS);
  }
  for (const lab of $("tl-scenes").children) lab.style.left = `${clipEls.get(lab.dataset.k).x}px`;
}

// ---------- what is in view: the seconds and the waves, drawn at the next frame ----------
// Only what is in view, and as much again on each side: a long script is as quick as a short one.
let viewDue = false;
function paintInView() {
  if (viewDue) return;
  viewDue = true;
  requestAnimationFrame(() => {
    viewDue = false;
    const sc = $("tl-scroll"), w = sc.clientWidth, a = sc.scrollLeft - w, b = sc.scrollLeft + 2 * w;
    if (!w) return;   // another page is shown: drawn when this one is back
    const step = tickStep(), from = Math.max(0, Math.floor(a / PPS / step)), to = Math.ceil(Math.min(b, $("tl-canvas").offsetWidth) / PPS / step);
    redrawn($("tl-ticks"), [step, PPS, from, to], () => Array.from({ length: Math.max(0, to - from) }, (_, k) => {
      const n = el("span", "tl-tick", tickLabel((from + k) * step));
      n.style.left = `${(from + k) * step * PPS}px`;
      return n;
    }));
    for (const c of clipEls.values()) if (c.x < b && c.x + c.w > a) drawWave(c, a - c.x, b - c.x);
  });
}
$("tl-scroll").addEventListener("scroll", () => {
  paintInView();
  $("tl-drop-hint").style.left = `${$("tl-scroll").scrollLeft}px`;   // kept at the left of the view
}, { passive: true });

const peakCache = new Map();  // url → Promise<{rate, p}>: the loudest sample of each 1/200 s
function peaksOf(url) {
  if (!peakCache.has(url)) {
    actx = actx || new AudioContext();
    peakCache.set(url, bufferOf(url).then(b => {
      if (!b) return null;
      const rate = 200, step = b.sampleRate / rate, n = Math.ceil(b.length / step);
      const p = new Float32Array(n);
      for (let c = 0; c < b.numberOfChannels; c++) {
        const d = b.getChannelData(c);
        for (let k = 0; k < n; k++) {
          let m = p[k];
          const e = Math.min(d.length, Math.floor((k + 1) * step));
          for (let j = Math.floor(k * step); j < e; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; }
          p[k] = m;
        }
      }
      return { rate, p };
    }));
    if (peakCache.size > 4000) peakCache.delete(peakCache.keys().next().value);
  }
  return peakCache.get(url);
}
// A clip's wave between a and b px of it, by the thousand: a canvas can only be so wide. The one
// drawn before stays (stretched with its clip) until this one is there, and as long as it is the same.
function drawWave(c, a, b) {
  const cvs = c.firstChild, v = c.wave, r = devicePixelRatio || 1;
  a = Math.max(0, Math.floor(a / 1000) * 1000);
  b = Math.min(c.w, Math.ceil(b / 1000) * 1000);
  const key = v ? JSON.stringify([v, c.w, a, b, r]) : "";
  if (cvs.shows === key) return;
  cvs.shows = key;
  if (!v) { cvs.width = 0; return; }
  const per = v.len / c.w, k0 = dbf(v.gain), w = c.w;
  peaksOf(v.url).then(pk => {
    if (!pk || cvs.shows !== key) return;
    const h = 16;
    cvs.style.left = `${a / w * 100}%`;
    cvs.style.width = `${(b - a) / w * 100}%`;
    cvs.style.transform = "";
    cvs.width = Math.round((b - a) * r);
    cvs.height = h * r;
    const g = cvs.getContext("2d");
    g.scale(r, r);
    g.fillStyle = v.ink;
    for (let x = 0; x < b - a; x++) {
      const p = Math.floor((v.from + (a + x) * per) * pk.rate), q = Math.max(p + 1, Math.floor((v.from + (a + x + 1) * per) * pk.rate));
      let m = 0;
      for (let k = p; k < q && k < pk.p.length; k++) if (pk.p[k] > m) m = pk.p[k];
      const y = Math.max(0.5, Math.min(1, m * k0) * h / 2);
      g.fillRect(x, h / 2 - y, 1, y * 2);
    }
  });
}

// ---------- the lanes' names ----------
// A lane's name: who speaks on it, or which sound lane. Mute and solo beside it, seen while the
// hand is on it or while they are on.
function laneName(ln) {
  const l = laneOf(ln.key);
  const d = el("div", "lane");
  if (ln.speaker) d.appendChild(avatar(ln.speaker));
  else { const av = el("span", "av"); av.appendChild(icon("vol")); d.appendChild(av); }
  d.appendChild(el("span", "lane-n", ln.name));
  d.appendChild(laneLevelField(ln.key));
  for (const [k, label, title] of [["mute", "M", T`消音`], ["solo", "S", T`このトラックだけ再生`]]) {
    const b = el("button", "lane-b" + (l[k] ? " on" : ""), label);
    b.dataset.tip = T`${title}：${l[k] ? T`オン` : T`オフ`}`;
    b.setAttribute("role", "switch");
    b.setAttribute("aria-checked", l[k] ? "true" : "false");
    b.onclick = e => { e.stopPropagation(); setLane(ln.key, { [k]: !l[k] }); };
    d.appendChild(b);
  }
  return d;
}
function setLane(key, change) {
  const l = { ...laneOf(key), ...change };
  return tlEdit(() => api("POST", "/api/lane", { key, gain: l.gain || 0, mute: !!l.mute, solo: !!l.solo }));
}
// A lane's level beside its name: the figure, dragged sideways (Shift: finer), or pressed to type.
function laneLevelField(key) {
  const g = laneOf(key).gain || 0;
  const f = numField({ k: key, value: g, min: LV_MIN, max: LV_MAX, step: 0.1, dec: 1, unit: "" }, v => f.classList.toggle("set", Math.abs(v) > 1e-6), v => setLane(key, { gain: v }));
  f.classList.add("lane-v");
  f.classList.toggle("set", Math.abs(g) > 1e-6);
  f.dataset.tip = T`このトラックの音量 dB`;
  f.addEventListener("dblclick", e => { e.stopPropagation(); if (g) setLane(key, { gain: 0 }); });
  return f;
}

// ---------- what is chosen: its level, and taking sounds away ----------
// In the bar, in seats of their own: the pin, the trash and, last, the chosen clips' level (dragged
// sideways, Shift finer, pressed to type, double-clicked back to 0dB). Greyed while nothing is chosen.
// Several chosen take the same level.
function chosenClips() {
  const tl = TL();
  const lines = tlItems.filter(x => tlSel.has(x.key) && x.dialogue !== null);
  const sounds = tl.sounds.filter(s => tlSel.has(`s${s.id}`));
  return { lines, sounds };
}
function paintSelTools() {
  const { lines, sounds } = chosenClips();
  const fixed = lines.length > 0 && lines.every(x => x.at !== null);
  const pin = $("tl-pin");
  pin.toggleAttribute("aria-disabled", !lines.length);
  pin.classList.toggle("on", fixed);
  pin.setAttribute("aria-pressed", fixed ? "true" : "false");
  pin.dataset.tip = !lines.length ? T`位置を固定 · セリフを選ぶと使えます` : fixed ? T`固定を解除 (P)` : T`位置を固定 (P)`;
  const b = $("tl-trash");
  b.toggleAttribute("aria-disabled", !lines.length && !sounds.length);
  b.dataset.tip = lines.length || sounds.length ? T`選択中のクリップを削除 (Del)` : T`削除 · クリップを選ぶと使えます`;
  const gains = [...lines.map(lineGainOf), ...sounds.map(s => s.gain || 0)];
  // Only when it changes: a level may be being typed in it.
  redrawn($("tl-vol"), [lines.map(x => [x.key, x.dialogue]), sounds.map(s => s.id), gains], () => levelSeat(lines, sounds, gains));
}
function levelSeat(lines, sounds, gains) {
  const none = !gains.length;
  const same = gains.every(g => Math.abs(g - gains[0]) < 1e-6);
  const g0 = none ? 0 : same ? gains[0] : 0;
  const of = lines.map(rowOf).filter(Boolean);
  $("tl-vol").classList.toggle("idle", none);
  const live = v => [...lines.map(x => x.key), ...sounds.map(s => `s${s.id}`)].forEach((k, n) => { const c = clipEls.get(k); if (c) c.firstChild.style.transform = `scaleY(${Math.min(4, dbf(v) / dbf(gains[n]))})`; });
  const commit = v => tlEdit(async number => {
    await sendAll(of.map(row => ["POST", "/api/linegain", { row, gain: v || null }]), number);
    for (const s of sounds) await api("PATCH", `/api/sounds/${s.id}`, { gain: v });
  });
  const f = numField({ k: "vol", value: g0, min: LV_MIN, max: LV_MAX, step: 0.1, dec: 1, unit: "dB", off: none }, live, commit);
  if (!none && !same) f.querySelector(".fld-v").textContent = "—";
  f.dataset.tip = none ? T`音量 · クリップを選ぶと使えます` : T`選択中のクリップの音量 · 左右にドラッグで変更（Shift で微調整）、クリックで入力、ダブルクリックで 0dB`;
  // Back to 0dB as a lane's level is: a double-click on the figure, not a button of its own.
  f.addEventListener("dblclick", e => { e.stopPropagation(); if (!none && gains.some(g => Math.abs(g) > 1e-6)) commit(0); });
  return [icon("vol"), f];
}
$("tl-pin").onclick = () => { if (!$("tl-pin").hasAttribute("aria-disabled")) togglePin(); };
$("tl-trash").onclick = () => removeChosen();
// The chosen clips taken away, as one step to undo: sounds off the timeline, lines out of the script.
function removeChosen() {
  const { lines, sounds } = chosenClips();
  if (!lines.length && !sounds.length) return;
  const gone = new Set(lines.map(rowOf));
  tlSel = new Set();
  return tlEdit(async () => {
    for (const s of sounds) await api("DELETE", `/api/sounds/${s.id}`);
    if (!lines.length) return;
    for (const row of rows) commitRow(row);
    for (const g of gone) g.el.remove();
    rows = rows.filter(r => !gone.has(r));
    if (!rows.length) { const nr = makeRow(""); rows.push(nr); editor.appendChild(nr.el); paintRow(0); }
    paintThreads();
    await save(true);   // the step was taken above, with the timeline
  });
}

// ---------- moving clips by hand ----------
// Where a start catches while dragged: the playhead and the ends of the other clips, within a few
// pixels, so zooming in gets past it, the nearest winning. `skip`: the clips that move with the hand;
// `also`: more places to catch on (a line's usual gap after the one before).
function snapTime(t, skip, also = []) {
  const near = 6 / PPS;
  const at = [tlTime, ...also];
  for (const x of tlItems) if (!skip.has(x.key)) at.push(x.start, x.end);
  for (const s of TL().sounds) if (!skip.has(`s${s.id}`)) at.push(s.start, s.start + s.len);
  let best = t, d = near;
  for (const a of at) if (Math.abs(a - t) < d) { d = Math.abs(a - t); best = a; }
  return best;
}
// Which clips are chosen, shown at once, without a drawing of the rest.
function showChosen() {
  for (const [k, c] of clipEls) c.classList.toggle("sel", tlSel.has(k));
  paintSelTools();
}
// Pressed on a clip: it alone is chosen, unless it was among several chosen (they move together).
function choose(key, e) {
  if (e.ctrlKey || e.metaKey || e.shiftKey) { if (tlSel.has(key)) tlSel.delete(key); else tlSel.add(key); }
  else if (!tlSel.has(key)) tlSel = new Set([key]);
  showChosen();
}

// Drag sideways: the gap to the line above (the first line: from the start). The lines after it
// go on from it, and are seen to while the hand moves; a line held at a time stays, and the lines
// after that go on from it. Past the start of the line above, in the same scene, the two lines
// change places (the script's order is the order lines start in).
function dragClip(e, it, c) {
  if (e.button !== 0) return;
  const alone = !tlSel.has(it.key) || tlSel.size === 1;
  choose(it.key, e);
  if (tlSel.size > 1 && tlSel.has(it.key)) { dragGroup(e, () => jumpTo(rows.indexOf(rowOf(it)))); return; }
  const prev = tlItems[tlItems.indexOf(it) - 1];
  let start = it.start, swap = false;
  const held = it.at !== null;
  const between = prev && rows.slice(prev.i + 1, it.i).some(r => parseRaw(r.raw).kind === "heading");
  const over = () => new Map([[it.key, held ? { at: start } : { gap: prev ? start - prev.end : start }]]);
  const guide = el("div", "tl-gap"), gapN = el("span", "tl-gap-n"), riser = el("div", "tl-gap-v");
  guide.appendChild(gapN);
  // The gap shown where it is: a line from the end of the line before to this one's start.
  const showGap = on => {
    if (!on) { guide.remove(); riser.remove(); return; }
    // A clip is drawn 2px short of its end, so the line starts where the one before is seen to end.
    const a = prev ? prev.end : 0, y = c.y + CLIP_H / 2, ax = a * PPS - (prev ? 2 : 0);
    guide.style.left = `${Math.min(ax, start * PPS)}px`;
    guide.style.width = `${Math.abs(start * PPS - ax)}px`;
    guide.style.top = `${y}px`;
    gapN.textContent = `${(start - a).toFixed(2)}s`;
    const py = prev ? clipEls.get(prev.key).y + CLIP_H / 2 : y;
    riser.style.left = `${ax}px`;
    riser.style.top = `${Math.min(py, y)}px`;
    riser.style.height = `${Math.abs(py - y)}px`;
    $("tl-canvas").append(guide, riser);
  };
  hold(e, { still: true,
    move: (ev, dx) => {
      c.classList.add("drag");
      // Caught by the nearest of the playhead, the clips' ends and the usual gap after the line before,
      // so a gap of 0 is reached even zoomed out, where 0 and the usual gap are a few pixels apart.
      const to = it.start + dx / PPS;
      swap = !held && prev && !between && to < prev.start - 6 / PPS;
      let s = snapTime(Math.max(0, to), new Set([it.key]), !held && prev ? [prev.end + it.def] : []);
      if (!held && prev) s = Math.max(prev.start - (swap ? 1 : 0), s);
      start = Math.max(0, Math.round(s * 100) / 100);
      placeClips(layoutTimeline(swap ? null : over()), swap ? { key: it.key, start } : null);
      showGap(!swap && !held);
      badge(swap || held ? ev : null, swap ? T`前と入れ替える` : T`${fmt(start)} に固定`);
    },
    done: () => { c.classList.remove("drag"); badge(null); showGap(false); },
    press: () => { if (alone) jumpTo(rows.indexOf(rowOf(it))); },
    drop: () => {
      if (it.dialogue === null) return;
      // One step to undo: the gap let go and the lines changing places.
      if (swap) return tlEdit(async number => {
        const row = rowOf(it), above = rowOf(prev);
        if (!row || !above) return;
        await api("POST", "/api/gap", { dialogue: number(row), gap: null });
        await moveRow(rows.indexOf(row), rows.indexOf(above), true);
      });
      moveLines(over());
    },
  });
}
// The chosen lines fixed at their times, or (all of them fixed already) let go. Let go, a clip
// stays where it is: it takes the gap it now has to the line before it.
function togglePin() {
  const lines = chosenClips().lines;
  if (!lines.length) return;
  const fix = lines.some(x => x.at === null);
  const asks = [];
  tlEdit(number => sendAll(asks, number), () => {
    for (const x of lines) {
      if (fix) { if (x.at === null) asks.push(...setLine(x, { at: x.start })); continue; }
      const prev = tlItems[tlItems.indexOf(x) - 1];
      asks.push(...setLine(x, { gap: prev ? x.start - prev.end : x.start, at: null }));
    }
  });
}
// A line's new gap or time (at: null lets it go), put in what is known of it at once, so nothing drawn
// before the answer puts it back. What is to be sent comes back.
function setLine(it, { gap, at }) {
  const row = rowOf(it), ls = row && lineState(rows.indexOf(row));
  if (!row) return [];
  const asks = [], known = ls ? [ls, TL().lines[ls.dialogue]].filter(Boolean) : [];
  if (gap !== undefined) {
    gap = Math.round(gap * 100) / 100;
    if (Math.abs(gap - it.def) < 1e-6) gap = null;
    for (const l of known) l.gap = gap;
    asks.push(["POST", "/api/gap", { row, gap }]);
  }
  if (at !== undefined) {
    if (at !== null) at = Math.max(0, Math.round(at * 100) / 100);
    for (const l of known) l.at = at;
    asks.push(["POST", "/api/pin", { row, at }]);
  }
  return asks;
}
async function sendAll(asks, number) {
  for (const [how, url, { row, ...body }] of asks) {
    const dialogue = row && number(row);
    // The line is gone meanwhile.
    if (dialogue === null) continue;
    await api(how, url, row ? { dialogue, ...body } : body);
  }
}
// Lines (a Map, line's key → {gap} or {at}) and sounds ([sound, what changes]) put where the hand left them.
function moveLines(over, sounds = []) {
  const asks = [];
  return tlEdit(number => sendAll(asks, number), () => {
    for (const [key, o] of over) {
      const it = tlItems.find(x => x.key === key);
      if (it && it.dialogue !== null) asks.push(...setLine(it, o));
    }
    for (const [s, change] of sounds) {
      Object.assign(TL().sounds.find(x => x.id === s.id) || {}, change);
      asks.push(["PATCH", `/api/sounds/${s.id}`, change]);
    }
  });
}
// Several chosen clips moved together by the same time: the sounds and the held lines by it, and
// the first free line among them by its gap (the free lines after it follow it, as they always do).
function dragGroup(e, press) {
  let dt = 0;
  const lines = tlItems.filter(x => tlSel.has(x.key));
  const firstFree = lines.find(x => x.at === null);
  const sounds = TL().sounds.filter(s => tlSel.has(`s${s.id}`)).map(s => ({ ...s }));
  const lead = Math.min(...lines.map(x => x.start), ...sounds.map(s => s.start));
  const over = () => {
    const m = new Map();
    for (const x of lines) if (x.at !== null) m.set(x.key, { at: x.at + dt });
    if (firstFree) m.set(firstFree.key, { gap: firstFree.gap + dt });
    return m;
  };
  hold(e, { still: true, press,
    move: (ev, dx) => {
      dt = Math.max(-lead, snapTime(lead + dx / PPS, tlSel) - lead);
      placeClips(layoutTimeline(over()), null);
      for (const s of sounds) putClip(clipEls.get(`s${s.id}`), (s.start + dt) * PPS);
      badge(ev, `${dt >= 0 ? "+" : ""}${dt.toFixed(2)}s`);
    },
    done: () => badge(null),
    drop: () => { moveLines(over(), sounds.map(s => [s, { start: s.start + dt }])); },
  });
}

// A sound: dragged by its body to another time or sound lane, by its ends to cut its head or
// tail, by the dots at its top corners to fade it in or out.
function dragSound(e, s0, c) {
  if (e.button !== 0) return;
  const s = { ...s0 }, n = { ...s0 }, key = `s${s.id}`, t = e.target;
  choose(key, e);
  const mode = t.closest(".cut.l") ? "l" : t.closest(".cut.r") ? "r" : t.closest(".fh.in") ? "fi" : t.closest(".fh.out") ? "fo" : "m";
  if (mode === "m" && tlSel.size > 1 && tlSel.has(key)) { dragGroup(e); return; }
  const skip = new Set([key]);
  hold(e, { still: true,
    move: (ev, dx) => {
      c.classList.add("drag");
      const d = dx / PPS;
      if (mode === "m") {
        n.start = Math.max(0, snapTime(s.start + d, skip));
        const e2 = snapTime(n.start + s.len, skip) - s.len;
        if (Math.abs(e2 - n.start) < 6 / PPS && n.start === s.start + d) n.start = Math.max(0, e2);
        // Up or down: onto the sound lane under the hand, or a new one under them all.
        const to = soundLaneAt(ev.clientY);
        if (to != null) n.lane = to;
      } else if (mode === "l") {
        const st = Math.max(0, snapTime(s.start + d, skip));
        const dd = Math.min(Math.max(st - s.start, -s.from), s.len - 0.05);
        n.start = s.start + dd; n.from = s.from + dd; n.len = s.len - dd;
        n.fade_in = Math.min(s.fade_in, n.len); n.fade_out = Math.min(s.fade_out, n.len - n.fade_in);
      } else if (mode === "r") {
        const en = snapTime(s.start + s.len + d, skip);
        n.len = Math.min(Math.max(0.05, en - s.start), s.seconds - s.from);
        n.fade_out = Math.min(s.fade_out, n.len); n.fade_in = Math.min(s.fade_in, n.len - n.fade_out);
      } else if (mode === "fi") {
        n.fade_in = Math.min(Math.max(0, s.fade_in + d), s.len - s.fade_out);
      } else {
        n.fade_out = Math.min(Math.max(0, s.fade_out - d), s.len - s.fade_in);
      }
      placeSound(c, n);
      badge(ev, mode === "fi" ? T`フェードイン ${n.fade_in.toFixed(2)}s` : mode === "fo" ? T`フェードアウト ${n.fade_out.toFixed(2)}s` : mode === "m" ? fmt(n.start) : T`長さ ${n.len.toFixed(2)}s`);
    },
    done: () => { c.classList.remove("drag"); badge(null); },
    drop: () => {
      const change = {};
      for (const k of ["lane", "start", "from", "len", "fade_in", "fade_out"]) if (n[k] !== s[k]) change[k] = n[k];
      if (Object.keys(change).length) moveLines(new Map(), [[s, change]]);
    },
  });
}

// Pressed on the lanes where there is no clip: let go, the choice goes; dragged, a box chooses the
// clips it touches. The playhead moves only on the ruler, so a box begun here never moves it.
$("tl-scroll").addEventListener("pointerdown", e => {
  if (e.button !== 0 || e.target.closest(".clip")) return;
  const cv = $("tl-canvas"), r0 = cv.getBoundingClientRect();
  if (e.clientY - r0.top <= 38) return;
  const x0 = e.clientX - r0.left, y0 = e.clientY - r0.top, band = el("div", "tl-band");
  const before = e.ctrlKey || e.metaKey || e.shiftKey ? [...tlSel] : [];
  hold(e, { still: true,
    move: (ev, dx, dy) => {
      const a = Math.min(x0, x0 + dx), b = Math.max(x0, x0 + dx), t = Math.min(y0, y0 + dy), u = Math.max(y0, y0 + dy);
      Object.assign(band.style, { left: `${a}px`, top: `${t}px`, width: `${b - a}px`, height: `${u - t}px` });
      if (!band.isConnected) cv.appendChild(band);
      tlSel = new Set(before);
      for (const [k, c] of clipEls) if (c.x < b && c.x + c.w > a && c.y < u && c.y + CLIP_H > t) tlSel.add(k);
      showChosen();
    },
    done: () => band.remove(),
    press: () => { tlSel = new Set(); },
  });
});
// P fixes the chosen lines (or lets them go) while the hand was last on the timeline, even though a
// press on a clip has put the caret in its line: then the key is the timeline's, not a letter typed.
let tlActive = false;
document.addEventListener("pointerdown", e => { tlActive = !!e.target.closest("#timeline"); }, true);
window.addEventListener("keydown", e => {
  if (!tlActive || $("view-script").hidden || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "p") return;
  if (e.target.closest("input, textarea, .fld") || !chosenClips().lines.length) return;
  e.preventDefault(); e.stopImmediatePropagation(); togglePin();
}, true);
// The chosen clips taken away; Escape lets the choice go.
document.addEventListener("keydown", e => {
  if ($("view-script").hidden || e.target.closest("input, textarea, .text, [contenteditable]")) return;
  if (e.key === "Delete" || e.key === "Backspace") {
    if (tlSel.size) { e.preventDefault(); removeChosen(); }
  } else if (e.key === "Escape" && tlSel.size) { tlSel = new Set(); paintTimeline(); }
});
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

// ---------- putting sounds on: dropped on the timeline ----------
// Read by the browser (wav, mp3, ogg… whatever it can play) and sent as a 16-bit wav.
function encodeWav(buf) {
  const ch = Math.min(2, buf.numberOfChannels), n = buf.length, rate = buf.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => { for (let k = 0; k < s.length; k++) out.setUint8(o + k, s.charCodeAt(k)); };
  str(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); str(8, "WAVEfmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  str(36, "data"); out.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { out.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 32767, true); o += 2; }
  return out.buffer;
}
async function addSound(f, start, lane) {
  actx = actx || new AudioContext();
  let buf;
  try { buf = await actx.decodeAudioData(await f.arrayBuffer()); } catch { flash(T`「${f.name}」は音声として読み込めません`); return; }
  flash(T`「${f.name}」を配置しています…`, 0);
  await tlEdit(async () => {
    const q = new URLSearchParams({ name: f.name, seconds: buf.duration, lane, start: Math.max(0, start) });
    const r = await fetch(`/api/sounds?${q}`, { method: "POST", body: encodeWav(buf) });
    if (!r.ok) { flash(await said(r), 5000); return; }
    const { id } = await r.json();
    tlSel = new Set([`s${id}`]);
    flash(T`「${f.name}」を配置しました`);
  });
}
// The sound lane at a height on the screen: a sound lane's own, the next new one under them all,
// or none (a speaker's lane).
function soundLaneAt(clientY) {
  const k = Math.floor((clientY - $("tl-canvas").getBoundingClientRect().top - LANE_TOP) / LANE_H);
  if (k >= tlLanes.length) return tlLanes.filter(l => l.sound != null).length;
  return k >= 0 && tlLanes[k].sound != null ? tlLanes[k].sound : null;
}
const soundLaneY = lane => LANE_TOP + (tlLanes.filter(l => l.speaker).length + lane) * LANE_H;
// Where a sound dropped at this place goes: the sound lane under the hand, else a new one under
// them all; at the time under the hand, caught by the playhead and the clips' ends.
function dropPlace(e) {
  const r = $("tl-canvas").getBoundingClientRect();
  const inLanes = e.clientX >= r.left && e.clientX <= r.right;
  const lane = soundLaneAt(e.clientY) ?? tlLanes.filter(l => l.sound != null).length;
  return { lane, start: inLanes ? snapTime(Math.max(0, (e.clientX - r.left) / PPS), new Set()) : tlTime };
}
// Shown while a sound is held over the timeline: where it will go.
const dropGhost = el("div", "tl-ghost");
function showDropPlace(e) {
  if (!e) { dropGhost.remove(); return; }
  const p = dropPlace(e);
  dropGhost.style.left = `${p.start * PPS}px`;
  dropGhost.style.top = `${soundLaneY(p.lane) + CLIP_IN}px`;
  dropGhost.textContent = p.lane >= tlLanes.filter(l => l.sound != null).length ? T`新しいトラック` : T`音${p.lane + 1}`;
  if (!dropGhost.isConnected) $("tl-canvas").appendChild(dropGhost);
}
// A file dropped on the timeline: a video goes in the video column; a sound where showDropPlace said.
function dropOnTimeline(e) {
  const files = [...e.dataTransfer.files];
  const v = files.find(f => f.type.startsWith("video/"));
  if (v) { putVideo(v); return; }
  const a = files.find(f => f.type.startsWith("audio/"));
  if (!a) { flash(T`配置できるのは、動画か音声のファイルです`); return; }
  const p = dropPlace(e);
  addSound(a, p.start, p.lane);
}

// ---------- playing the whole script, as on the timeline ----------
function setPlayIcon(on) {
  const b = $("tl-play");
  b.querySelector("use").setAttribute("href", on ? "#i-tpause" : "#i-tplay");
  b.setAttribute("aria-label", on ? T`一時停止` : T`再生`);
  b.dataset.tip = on ? T`一時停止 (Space, Alt+Enter)` : T`再生 (Space, Alt+Enter)`;
}
// Every line is put on one clock at its own time, as on the timeline: lines that overlap sound
// together, as they are written out. Playing goes on from the playhead, in the middle of a line too.
let actx = null;
const bufCache = new Map();   // url → Promise<AudioBuffer>
function bufferOf(url) {
  if (!bufCache.has(url)) bufCache.set(url, fetch(url).then(r => r.arrayBuffer()).then(b => actx.decodeAudioData(b)).catch(() => null));
  if (bufCache.size > 400) bufCache.delete(bufCache.keys().next().value);
  return bufCache.get(url);
}
// What sounds on the timeline as it stands: the lines that have a take, then the sounds.
function soundsOn() {
  return [
    ...layoutTimeline().filter(x => x.url).map(x => ({ i: x.i, url: x.url, start: x.start, end: x.end, gain: lineGainOf(x), lane: `@${x.speaker}` })),
    ...TL().sounds.map(s => ({ url: mediaUrl(s.file), start: s.start, end: s.start + s.len, from: s.from, len: s.len, gain: s.gain || 0, fade_in: s.fade_in, fade_out: s.fade_out, lane: `s${s.lane}` })),
  ];
}
// With the last sound, or at OUT.
function playEnd(parts) {
  const last = Math.max(0, ...parts.map(x => x.end)), out = areaOut();
  return out !== null && out > (areaIn() ?? 0) ? Math.min(last, out) : last;
}
// Before its sounds are put on the clock (at is 0 while they load), a scene stands at its start.
const sceneTime = () => scene ? scene.t0 + (scene.at ? Math.max(0, actx.currentTime - scene.at) : 0) : tlTime;
async function playFrom(rowIndex) {
  stopAll();
  tlHandMoved = false;
  const parts = soundsOn();
  if (!parts.length) { flash(T`再生できるテイクがまだありません`); return; }
  const from = areaIn() ?? 0, end = playEnd(parts), lines = parts.filter(x => x.i != null);
  let t0 = tlTime;
  if (rowIndex != null) { const it = lines.find(x => x.i >= rowIndex); t0 = it ? it.start : 0; }
  // Inside the work area while it is on: from its start when the playhead stands outside it.
  else if (t0 < from - 0.01 || t0 >= end - 0.01) t0 = from;
  if (t0 >= end - 0.01) t0 = 0;
  actx = actx || new AudioContext();
  if (actx.state === "suspended") await actx.resume();
  const master = actx.createGain();
  master.gain.value = MUTED ? 0 : hearLevel();
  master.connect(actx.destination);
  scene = { parts, nodes: [], lanes: {}, master, t0, at: 0, end, from };
  // From the first line to the last: heard through, once it comes to its end.
  if (lines.length && t0 <= lines[0].start + 0.05 && end >= Math.max(...parts.map(x => x.end)) - 0.05) scene.whole = wholeOf(lines);
  setPlayIcon(true);
  putOnClock(scene);
}
// The scene's sounds put on its clock, each when it is read; it starts once those of its first
// seconds are. Done again when they change while it plays: what sounds stops, and goes on as it is
// now, at the same moment.
async function putOnClock(my) {
  const { parts } = my, t = sceneTime(), todo = parts.filter(x => x.end > t + 0.01);
  const mine = () => scene === my && my.parts === parts;
  await Promise.all(todo.filter(x => x.start < t + 5).map(x => bufferOf(x.url)));
  if (!mine()) return;
  my.at = my.at || actx.currentTime + 0.05;
  const clock = Math.max(my.at, actx.currentTime + 0.02);
  for (const n of my.nodes) { try { n.stop(clock); } catch {} }
  my.nodes = [];
  for (const x of todo) bufferOf(x.url).then(b => { if (b && mine()) startPart(my, x, b, Math.max(clock, actx.currentTime)); });
  startTicking();
}
// One of them, from where the scene is at `clock`.
function startPart(my, x, b, clock) {
  const begin = my.at + x.start - my.t0;              // where its start is on the clock
  const when = Math.max(begin, clock), off = when - begin, len = x.len ?? b.duration;
  if (off >= len) return;
  // One level for each lane, so mute, solo and its level are heard at once while playing.
  if (!my.lanes[x.lane]) { const g = actx.createGain(); g.gain.value = laneLevel(x.lane); g.connect(my.master); my.lanes[x.lane] = g; }
  const n = actx.createBufferSource(), g = actx.createGain(), top = dbf(x.gain), fi = x.fade_in || 0, fo = x.fade_out || 0;
  n.buffer = b;
  n.connect(g);
  g.connect(my.lanes[x.lane]);
  // The fades, as gain over the clock: up from silence, and down to it.
  const level = t => top * (t < fi ? t / fi : 1) * (fo && t > len - fo ? Math.max(0, (len - t) / fo) : 1);
  g.gain.setValueAtTime(level(off), when);
  if (fi > off) g.gain.linearRampToValueAtTime(top, begin + fi);
  if (fo) {
    const a = Math.max(off, len - fo);
    g.gain.setValueAtTime(level(a), begin + a);
    g.gain.linearRampToValueAtTime(0, begin + len);
  }
  n.start(when, (x.from || 0) + off, len - off);
  n.stop(Math.min(begin + len, my.at + my.end - my.t0));
  my.nodes.push(n);
}
// Something on the timeline changed while it plays: it is heard as it is now.
function hearChange() {
  if (!scene) return;
  const parts = soundsOn(), end = playEnd(parts), same = JSON.stringify(parts) === JSON.stringify(scene.parts);
  scene.from = areaIn() ?? 0;
  if (same && end === scene.end) return;
  Object.assign(scene, { parts, end });
  putOnClock(scene);
}
// One frame of playing: the time, the rows that sound now, and the end, where it goes round again
// or stops.
function advance() {
  tlTime = sceneTime();
  markPlaying();
  if (tlTime < scene.end) return;
  if (scene.whole) { heardWhole = scene.whole; paintNext(); }
  const back = scene.from;
  if (tlLoop) { tlTime = back; playFrom(null); return; }
  stopAll();
  if (areaOut() !== null) tlTime = back;
}
// The lanes' levels heard as they are now (a lane muted or soloed while playing).
function applyLanes() {
  if (!scene) return;
  for (const [key, g] of Object.entries(scene.lanes)) g.gain.value = laneLevel(key);
}
// The rows whose lines sound now are marked; the last one begun is kept in view.
function markPlaying() {
  const t = sceneTime();
  const now = scene.parts.filter(x => x.i != null && x.start <= t && t < x.end);
  const key = now.map(x => x.i).join(",");
  if (key === playingShown) return;
  playingShown = key;
  document.querySelectorAll(".row.playing").forEach(r => r.classList.remove("playing"));
  for (const x of now) if (rows[x.i]) rows[x.i].el.classList.add("playing");
  const last = now[now.length - 1];
  if (last && rows[last.i]) rows[last.i].el.scrollIntoView({ block: "nearest" });
}
$("tl-play").onclick = () => (scene ? stopAll() : playFrom(null));
// Space plays and stops, unless it is a space being written: in the script while writing, it types.
// Pressed on the timeline last, it plays and stops even while the script keeps the caret.
let lastPlace = "script";
document.addEventListener("pointerdown", e => { lastPlace = e.target.closest("#timeline") ? "timeline" : "script"; }, true);
document.addEventListener("keydown", e => {
  if (e.key !== " " || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || $("view-script").hidden) return;
  const writing = e.target.closest && e.target.closest("input, textarea, select, [contenteditable]");
  if (writing && !(lastPlace === "timeline" && e.target.closest(".text, #plain"))) return;
  if (!writing && e.target.closest && e.target.closest("button, [role=switch], [role=slider], .who")) { if (lastPlace !== "timeline") return; }
  e.preventDefault();
  if (scene) stopAll(); else playFrom(null);
}, true);
// While writing, Alt keeps hold of the sound: Alt+Enter plays and stops the whole from the playhead,
// Alt+1–4 hears that take of the line being written, adopting nothing.
document.addEventListener("keydown", e => {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || $("view-script").hidden) return;
  if (e.code === "Enter" || e.code === "NumpadEnter") { e.preventDefault(); if (scene) stopAll(); else playFrom(null); return; }
  const n = /^(Digit|Numpad)([1-9])$/.exec(e.code);
  if (!n || +n[2] > state.takes_per_line) return;
  e.preventDefault();
  let ls = null;
  if (view === "text") {
    const li = plainCaretLine(), l = state.lines[li];
    if (l && l.raw === plain.value.split("\n")[li]) ls = l;
  } else ls = lineState(rows.findIndex(r => r.el.classList.contains("focus")));
  const t = ls && ls.takes[+n[2] - 1];
  if (!t) return;
  toggleOrPlay(t.url, [...document.querySelectorAll(".cell.ready")].find(c => c.dataset.url === t.url) || null);
}, true);
// I and O, as in an editor: IN and OUT where the playhead stands. Not while writing, as Space.
document.addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if ((k !== "i" && k !== "o") || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || $("view-script").hidden) return;
  const writing = e.target.closest && e.target.closest("input, textarea, select, [contenteditable]");
  if (writing && !(lastPlace === "timeline" && e.target.closest(".text, #plain"))) return;
  e.preventDefault();
  $(k === "i" ? "tl-in" : "tl-out").click();
}, true);

// The server makes takes nearest the cursor first: it is told the line the cursor is on.
let toldFocus = null;
function tellFocus(i) {
  if (i < 0 || i === toldFocus) return;
  toldFocus = i;
  send("POST", "/api/focus", { line: i }).catch(() => {});
}
function focusedIndex() {
  const i = rows.findIndex(r => r.el.contains(document.activeElement));
  return i < 0 ? null : i;
}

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

// ---------- server ----------
// Answers can come back out of order: only the newest asked is painted.
let refreshSeq = 0, newest = null;
let rebuildDue = false;   // the rows are to be made again by whichever answer is painted
function refresh(forceRebuild, given) {
  if (forceRebuild) rebuildDue = true;
  return (newest = refreshNow(given));
}
async function refreshNow(given) {
  const my = ++refreshSeq;
  const s = given || await getJson("/api/state").catch(err => { if (my === refreshSeq) rebuildDue = false; throw err; });
  if (s.health) s.health.detail = told(s.health.detail);
  for (const l of s.lines) if (l.error) l.error = told(l.error);
  // Overtaken: who waits for it waits for the one after it.
  if (my !== refreshSeq) return newest;
  // Nor one from before a move on the timeline that is still being told: another comes after it.
  if (settling && !rebuildDue && !given) return;
  // An agent or another tab opened a different script: follow it, in place. Not waited for: it waits
  // for the saves, and one of those may be waiting for this.
  if (state && s.path !== state.path && !given) {
    if (!entering) enterScript(null, !$("view-script").hidden).catch(console.error);
    return;
  }
  const forceRebuild = rebuildDue;
  rebuildDue = false;
  // Changed by someone else (an agent, an editor): a step of its own to undo, as one's own changes are.
  const before = undoStack[undoStack.length - 1];
  if (state && s.path === state.path && s.text !== state.text && s.text !== sentText && !(before && before.text === state.text)) {
    undoStack.push(snapshot());
    redoStack.length = 0;
  }
  state = s;
  if (!heard) { heard = new Set(s.lines.flatMap(l => [...(l.takes || []), ...(l.old_takes || [])]).filter(Boolean).map(t => t.url)); keepHeard(); }
  if (inoutFor !== s.path) { inoutFor = s.path; loadInOut(); }
  setPaintContext();
  if (viewReady) document.body.classList.remove("loading");
  const name = s.path.split(/[\\/]/).pop();
  // Not while the name is being typed in: what is typed is newer.
  if (!$("title").isContentEditable) {
    $("title").textContent = name.replace(/\.txt$/, "");
    document.title = `${name.replace(/\.txt$/, "")} — 321CUE`;
  }
  const st = $("status");
  st.textContent = "";
  paintPrep($("prep"), s.health);
  if (s.health && s.health.preparing) {
    // Said in its own place, under the bar.
  } else if (s.health && !s.health.ok) {
    const x = el("span", "idle", s.health.switchable ? s.health.detail : T`音声エンジンが停止しています`);
    x.title = x.textContent;
    st.appendChild(x);
  } else if (s.auto) {
    if (s.lines_generating || s.lines_waiting) st.appendChild(el("span", "busy", T`生成中 ${s.lines_generating + s.lines_waiting}行`));
  } else if (s.lines_generating) st.appendChild(el("span", "busy", T`生成中 ${s.lines_generating}行`));
  // The voice software set to wait for "生成": manual, and 自動 cannot be chosen.
  paintChoice($("set-mode"), "auto", yesNo(s.auto));
  $("set-mode").querySelector('[data-auto="1"]').disabled = s.always_manual;
  paintGen();

  const mine = rows.length && currentText() === s.text;
  // Someone else's change is shown at once when nothing here is half done: no line typed in or on
  // its way to be saved, no window open on a line, no words chosen. Else a little later; what is
  // saved meanwhile is put together with it on the server.
  const chosen = getSelection();
  const still = !holding && !rowPick && !rows.some(r => r.dirty) && currentText() === baseText && !floating() && $("selbar").hidden && (chosen.isCollapsed || !editor.contains(chosen.anchorNode));
  clearTimeout(behindTimer);
  const behind = !mine && s.version !== version;
  if (forceRebuild || !rows.length || (behind && still)) rebuildInPlace();
  else {
    if (mine) { version = s.version; baseText = s.text; }
    else if (behind) behindTimer = setTimeout(() => refresh(false), 1000);
    paintRows(false);
  }
  if (view === "text" && !$("view-script").hidden) followPlain();
  paintMarks();
  if (view === "text") paintPlainSideSoon();
  paintTimeline();
  paintNext();
  paintVideo();
  paintSide();
  if (personName && !$("view-person").hidden) reloadPerson();
  if (!$("view-people").hidden) paintPeople();
  if (!$("view-settings").hidden) paintSettings();
}

let behindTimer = 0;
let sentText = null;   // the script as last sent to be saved from here
// The rows made again from the script, with the caret on the line it was on, at its letter.
function rebuildInPlace() {
  const at = focusedIndex(), top = editor.scrollTop;
  if (at === null) { buildRows(); editor.scrollTop = top; return; }
  const raw = rows[at].raw, off = caretOffset(rows[at].el.querySelector(".text"));
  buildRows();
  let to = Math.min(at, rows.length - 1);
  rows.forEach((r, i) => { if (r.raw === raw && (rows[to].raw !== raw || Math.abs(i - at) < Math.abs(to - at))) to = i; });
  editor.scrollTop = top;
  placeCaret(openText(rows[to]), off);
}
// Saved: the version of what was sent is what is on the screen; others' changes come with the refresh.
async function saved(res) {
  const x = await res.json();
  if (x.lost.length) flash(T`同じ行がAIなどにも編集されていたため、あなたの編集を残しました：${x.lost.map(l => l.trim()).filter(Boolean).join(T`、`).slice(0, 80)}`, 8000);
  return x.version;
}
let noticeTimer = null;
function flash(msg, ms = 3000) {
  $("notice").textContent = msg;
  $("notice").hidden = false;
  clearTimeout(noticeTimer);
  if (ms) noticeTimer = setTimeout(() => { $("notice").hidden = true; }, ms);
}

// The server tells of changes to the script open now; another script opened, the stream is opened anew.
let es = null;
let pending = false;
function connectEvents() {
  if (es) es.close();
  es = new EventSource("/api/events");
  // What changed before it was listening is asked for once it is.
  es.onopen = () => refresh(false);
  es.onmessage = () => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; refresh(false); }, 60);
  };
}
connectEvents();
let viewReady = false;
if (!location.hash && sessionStorage.getItem("cue.jump") === null) history.replaceState(null, "", "#/home");
const scriptsFirst = loadScripts();
loadSettings().then(() => refresh(true)).then(() => { route(); return firstView(); }).then(() => scriptsFirst).then(() => {
  const j = sessionStorage.getItem("cue.jump");
  if (j !== null) { sessionStorage.removeItem("cue.jump"); jumpTo(Number(j)); }
  else if (location.hash === "#/" && view === "rich" && rows[0]) placeHead(rows[0]);
  else if (location.hash === "#/" && view === "text") plain.focus({ preventScroll: true });
});

// The middle button held over the script: it goes up and down with the hand, as the timeline does.
for (const box of [$("editor"), $("plain-wrap")]) {
  box.addEventListener("mousedown", e => { if (e.button === 1) e.preventDefault(); });
  box.addEventListener("auxclick", e => { if (e.button === 1) e.preventDefault(); });
  box.addEventListener("pointerdown", e => {
    if (e.button !== 1) return;
    const t0 = box.scrollTop;
    document.body.style.cursor = "grabbing";
    hold(e, { slack: 0, move: (ev, dx, dy) => { box.scrollTop = t0 - dy; }, done: () => { document.body.style.cursor = ""; } });
  });
}

// ---------- the timeline's height and the video's width ----------
// Each an edge to drag, like the sidebar's; double-click for the usual size. Kept in this browser.
function grip(id, cursor, start, move, key, reset) {
  const g = $(id);
  g.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    g.classList.add("held");
    document.body.style.cursor = cursor;
    const s0 = start(e);
    hold(e, {
      move: ev => { localStorage.setItem(key, String(move(s0, ev))); },
      done: () => { g.classList.remove("held"); document.body.style.cursor = ""; paintTimeline(); } });
  });
  g.addEventListener("dblclick", () => { localStorage.removeItem(key); reset(); paintTimeline(); });
}
function setTlHeight(h) {
  if (h == null) { document.body.style.removeProperty("--tl-h"); return null; }
  h = Math.round(Math.max(90, Math.min(innerHeight * 0.7, h)));
  document.body.style.setProperty("--tl-h", `${h}px`);
  return h;
}
function setVidWidth(w) {
  if (w == null) { document.body.style.removeProperty("--vid-w"); return null; }
  w = Math.round(Math.max(160, Math.min(innerWidth * 0.5, w)));
  document.body.style.setProperty("--vid-w", `${w}px`);
  return w;
}
if (localStorage.getItem("cue.tlHeight")) setTlHeight(Number(localStorage.getItem("cue.tlHeight")));
if (localStorage.getItem("cue.vidWidth")) setVidWidth(Number(localStorage.getItem("cue.vidWidth")));
grip("tl-grip", "row-resize", e => [e.clientY, document.querySelector(".tl-body").offsetHeight],
  ([y, h], ev) => setTlHeight(h + y - ev.clientY), "cue.tlHeight", () => setTlHeight(null));
grip("vid-grip", "col-resize", e => [e.clientX, $("tl-video").offsetWidth],
  ([x, w], ev) => setVidWidth(w + x - ev.clientX), "cue.vidWidth", () => setVidWidth(null));

// ---------- copy: whole lines go out as the script has them ----------
// A selection over more than one line (or a whole line) is copied as those lines of the file, with
// who speaks and the line's acting: @名前(演技) セリフ. Inside one line's words, the words alone.
editor.addEventListener("copy", e => {
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) return;
  const r = s.getRangeAt(0);
  const hit = rows.filter(x => r.intersectsNode(x.el));
  if (!hit.length) return;
  const one = hit.length === 1 && hit[0].el.querySelector(".text").contains(r.startContainer) && hit[0].el.querySelector(".text").contains(r.endContainer);
  if (one) {
    const t = hit[0].el.querySelector(".text");
    if (s.toString().length < typedLength(t)) return;
  }
  e.preventDefault();
  e.clipboardData.setData("text/plain", hit.map(x => lstrip(readRow(x))).join("\n"));
});

// ---------- text: the script file as it is ----------
// One text to write in, as the file is. Its marks (@名前, (演技), [ ](…), # , //) are drawn faint in a
// layer behind it; nothing moves the caret. Written back a moment after typing stops.
const plain = $("plain"), plainBack = $("plain-back"), plainWrap = $("plain-wrap");
let view = localStorage.getItem("cue-view") === "text" ? "text" : "rich";
let plainTimer = 0;
// A line of the text view, letter by letter: what it is drawn as, and what is wrong with it (as a
// type checker tells: the letters stay as typed, the wrong part gets a wavy line and, under the
// hand, why).
function plainMarks(line, judge) {
  const n = line.length, cls = new Array(n).fill(""), bad = new Array(n).fill("");
  const set = (a, b, c) => { for (let k = Math.max(0, a); k < Math.min(n, b); k++) cls[k] = c; };
  const wrong = (a, b, why) => { if (judge) for (let k = Math.max(0, a); k < Math.min(n, b); k++) if (!bad[k]) bad[k] = why; };
  const t = lstrip(line), L = n - t.length, p = parseRaw(line);
  if (p.kind === "heading") { const k = L + t.length - p.body.length; set(L, k, "m"); set(k, n, "h"); }
  else if (p.kind === "memo") { set(L, n, "memo"); if (/^([>＞]|\/\/|／／)/.test(t)) set(L, L + t.length - p.body.length, "m"); }
  else if (p.kind === "dialogue") {
    const head = t.slice(0, t.length - p.body.length), B = L + head.length;
    const m = /^([@＠])([^(（ 　\t]*)(.*)$/s.exec(head) || ["", "", "", ""];
    const N = L + 1, A = N + m[2].length;
    set(L, N, "m"); set(N, A, "n"); set(A, B, "a");
    const conv = (state && state.acting) || null;
    const name = m[2], act = m[3].replace(/[ 　\t]+$/, "");
    if (OPEN(act[0]) && closingParen(act, 0) < 0) wrong(A, A + act.length, T`かっこが閉じていません`);
    if (state && name) {
      if (!persona(name)) wrong(N, A, T`ペルソナがまだありません`);
      else if (personaMissing(name)) wrong(N, A, T`声が設定されていません`);
    }
    if (conv && p.acting && !conv.acting[p.acting]) wrong(A, A + act.length, T`演技タグに変換できません`);
    const body = p.body;
    for (const x of body.matchAll(/(\[|\]|[(（][^)）]*[)）])/g)) set(B + x.index, B + x.index + x[0].length, x[0].length > 1 ? "a" : "m");
    // A bracket never closed: from it to the end of the line.
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (c === "\\" && i + 1 < body.length && isEsc(body[i + 1])) { i++; continue; }
      if ((c === "[" && closingAt(body, i) < 0) || (OPEN(c) && closingParen(body, i) < 0)) { wrong(B + i, n, T`かっこが閉じていません`); break; }
    }
    if (conv) for (const q of pieces(body)) {
      if (q.t === "point" && !conv.sound[q.w]) wrong(B + q.o, B + q.o + q.len, T`演技タグに変換できません`);
      if (q.t === "range" && !conv.acting[q.acting]) wrong(B + q.to + q.wl + 1, B + q.o + q.len, T`演技タグに変換できません`);
    }
  }
  return { cls, bad };
}
// The line the caret is on is not judged: a line half typed is not yet wrong.
function plainCaretLine() {
  if (document.activeElement !== plain) return -1;
  return plain.value.slice(0, plain.selectionStart).split("\n").length - 1;
}
let plainJudged = -2;
function paintPlain() {
  const out = [];
  const skip = plainJudged = plainCaretLine();
  plain.value.split("\n").forEach((line, li) => {
    const { cls, bad } = plainMarks(line, li !== skip);
    let h = "";
    for (let a = 0; a < line.length;) {
      let b = a + 1;
      while (b < line.length && cls[b] === cls[a] && bad[b] === bad[a]) b++;
      const c = [cls[a], bad[a] ? "bad" : ""].filter(Boolean).join(" ");
      const piece = esc(line.slice(a, b));
      h += c ? `<span class="${c}"${bad[a] ? ` data-why="${esc(bad[a])}"` : ""}>${piece}</span>` : piece;
      a = b;
    }
    out.push(`<span class="ln">${h}</span>`);
  });
  plainBack.innerHTML = out.join("\n") + "\n";
  paintPlainSideSoon();
  plain.style.height = "auto";
  plain.style.height = `${plain.scrollHeight}px`;
}
// The script the text was filled with, or last saved as: what a change here is made to.
let plainAt = { text: null, version: "" };
function setPlain() {
  plain.value = state ? state.text : "";
  plainAt = { text: plain.value, version: state ? state.version : "" };
}
// Someone else's change comes into the text at once, unless something typed here is still to be saved.
function followPlain() {
  if (plain.value === state.text) { plainAt = { text: state.text, version: state.version }; return; }
  if (plain.value !== plainAt.text) return;
  // The caret stays by its words: moved by what came in or went above it.
  const a = plain.value, b = state.text, top = plainWrap.scrollTop, focused = document.activeElement === plain;
  let head = 0, tail = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const move = p => (p <= head ? p : p >= a.length - tail ? p + b.length - a.length : Math.min(p, b.length - tail));
  const [s, e] = [move(plain.selectionStart), move(plain.selectionEnd)];
  setPlain();
  paintPlain();
  if (focused) plain.setSelectionRange(s, e);
  plainWrap.scrollTop = top;
}
function savePlain() {
  clearTimeout(plainTimer);
  return inTurn(async () => {
    const path = state && state.path, text = plain.value;
    if (!state || text === state.text || text === plainAt.text) return;
    sentText = text;
    keepStep();
    const res = await send("PUT", "/api/script", { path, text, base: plainAt.version });
    if (res.status === 409) {
      await overtaken(text);
      if (!entering) { setPlain(); paintPlain(); }
      return;
    }
    if (!res.ok) throw await refusal(res);
    const v = await saved(res);
    if (path !== state.path) return;
    plainAt = { text, version: v };
    await refresh(false).catch(console.error);   // it is saved all the same
  });
}
function savePlainSoon() {
  clearTimeout(plainTimer);
  plainTimer = setTimeout(() => (composing ? savePlainSoon() : savePlain()), 700);
}
plain.addEventListener("input", () => { paintPlain(); savePlainSoon(); });
// The takes of the text view, at the right of each line as in the rich view: only for a line as it
// was saved (a line being typed has none until it is saved and its voice made anew).
const plainSide = el("div", "plain-side");
plainWrap.appendChild(plainSide);
let plainSideFrame = 0;
function paintPlainSideSoon() {
  if (plainSideFrame) return;
  plainSideFrame = requestAnimationFrame(() => { plainSideFrame = 0; paintPlainSide(); });
}
function paintPlainSide() {
  if (view !== "text" || !state || $("view-script").hidden) { plainSide.textContent = ""; plainSide.madeFrom = null; return; }
  const lines = plain.value.split("\n");
  const top0 = plainBack.offsetTop;
  // Drawn again only for what changed: a press on a take is not lost to a drawing in between.
  const from = JSON.stringify([top0, plainBack.offsetWidth, isDark(), plain.value, state.path, rows.map((r, i) => rowKey(i))]);
  if (plainSide.madeFrom === from) return;
  plainSide.madeFrom = from;
  plainSide.textContent = "";
  plainBack.querySelectorAll(":scope > .ln").forEach((ln, i) => {
    const row = rows[i];
    if (!row || row.raw !== lines[i] || !lineState(i)) return;
    const p = parseRaw(row.raw);
    if (p.kind !== "dialogue" || !plainWords(p.body)) return;
    const box = el("div", "ps");
    // The line's own height is 30px, its letters' box less.
    box.style.top = `${top0 + ln.offsetTop - (30 - ln.getClientRects()[0].height) / 2}px`;
    paintSide1(i, box);
    for (const b of box.querySelectorAll("button, [tabindex]")) b.tabIndex = -1;
    plainSide.appendChild(box);
  });
}
addEventListener("resize", () => { if (view === "text") paintPlainSideSoon(); });
// The caret going to another line: the line left is judged, the line entered is not.
for (const ev of ["keyup", "mouseup", "focus", "blur"]) plain.addEventListener(ev, () => { if (plainCaretLine() !== plainJudged) paintPlain(); });
// Under the hand, why a part is marked wrong.
plainWrap.addEventListener("mousemove", e => {
  for (const b of plainBack.querySelectorAll(".bad")) for (const r of b.getClientRects()) {
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      const key = { plain: true, why: b.dataset.why, el: b };
      if (tipOn && tipOn.plain && tipOn.el === b) return;
      showTip(key, r, b.dataset.why);
      return;
    }
  }
  if (tipOn && tipOn.plain) hideTip();
});
plainWrap.addEventListener("mouseleave", () => { if (tipOn && tipOn.plain) hideTip(); });

// ---------- candidates as the marks are typed, in both views ----------
// After @ the names, after a line's ( or a range's ]( the acting, after a ( in the words the
// sounds (in the rich view, a range's ]( and a ( in the line being edited): a list under the caret, which the typing goes on through (the keyboard stays in the
// text, and typed letters narrow it). Tab lights the next, Enter takes the one lit; a list with none lit lets
// Enter be a new line. Only what is taken closes its bracket: a ( typed alone stays alone.
const acEl = document.createElement("div");
acEl.id = "ac";
acEl.hidden = true;
document.body.appendChild(acEl);
let acCtx = null, acList = [], acHot = -1, acShut = null, acSeq = 0;
// The line being edited in the rich view: its words only, the name and line acting being apart.
// What stands before the caret in an acting or a sound begun. An English name has spaces in it:
// (cheerful, an|
const NAME_BEGUN = LANG === "ja" ? "([^ 　\\t()（）\\[\\]\\\\]*)$" : "((?:[A-Za-z,] |[^ 　\\t()（）\\[\\]\\\\])*)$";
const IN_ACTING = new RegExp(`\\][(（]${NAME_BEGUN}`), IN_SOUND = new RegExp(`(^|[^\\\\\\]])[(（]${NAME_BEGUN}`), IN_HEAD = new RegExp(`^[ 　\\t]*[@＠][^ 　\\t()（）\\[\\]]+[(（]${NAME_BEGUN}`);
function richContext() {
  const t = document.activeElement;
  const row = t && t.classList.contains("text") && rows.find(r => r.el.contains(t));
  const s = getSelection();
  if (!row || t.dataset.rendered || !s.rangeCount || !s.isCollapsed) return null;
  if (parseRaw(readRow(row)).kind !== "dialogue") return null;
  const body = t.textContent, at = caretOffset(t);
  if (at <= headLen(body)) return null;
  const before = body.slice(0, at), after = body.slice(at);
  let m;
  if ((m = IN_ACTING.exec(before))) return { want: "acting", q: m[1], from: at - m[1].length, at, after, row, t };
  if ((m = IN_SOUND.exec(before))) return { want: "sound", q: m[2], from: at - m[2].length, at, after, row, t };
  return null;
}
function plainContext() {
  const v = plain.value, at = plain.selectionStart;
  if (at !== plain.selectionEnd) return null;
  const ls = v.lastIndexOf("\n", at - 1) + 1;
  let le = v.indexOf("\n", at);
  if (le < 0) le = v.length;
  const before = v.slice(ls, at), after = v.slice(at, le);
  let m;
  if ((m = /^[ 　\t]*[@＠]([^ 　\t()（）\[\]]*)$/.exec(before))) return { want: "name", q: m[1], from: at - m[1].length, at, after };
  if ((m = IN_HEAD.exec(before))) return { want: "acting", head: true, q: m[1], from: at - m[1].length, at, after };
  // In the words of a line someone says (after its head).
  if (!/^[ 　\t]*[@＠][^ 　\t]*[ 　\t]/.test(before)) return null;
  if ((m = IN_ACTING.exec(before))) return { want: "acting", q: m[1], from: at - m[1].length, at, after };
  if ((m = IN_SOUND.exec(before))) return { want: "sound", q: m[2], from: at - m[2].length, at, after };
  return null;
}
async function acCandidates(ctx) {
  if (ctx.want === "name") {
    const used = rows.map(r => parseRaw(r.raw)).filter(x => x.kind === "dialogue").map(x => x.speaker);
    const names = [...new Set([...used, ...((state && state.personas) || []).map(x => x.name)])].filter(Boolean);
    return names.filter(n => n.includes(ctx.q)).map(n => ({ label: n, name: n }));
  }
  const pal = await loadPalette(ctx.want);
  const seen = new Set(), out = [];
  for (const c of [...usedInScript(ctx.want, pal).map(([c]) => c), ...pal.items]) {
    if (seen.has(c.label) || !c.label.includes(ctx.q.toLowerCase())) continue;
    seen.add(c.label);
    out.push({ label: c.label, group: c.group });
  }
  // Then the nearest in meaning, as the window's search finds them.
  if (ctx.q) {
    const r = await actingLike(ctx.want, ctx.q);
    for (const c of (r && r.items) || []) if (!seen.has(c.label)) { seen.add(c.label); out.push({ label: c.label, group: c.group }); }
  }
  return out;
}
// An answer still on its way does not open it again.
function acHide() { acSeq++; acEl.hidden = true; acCtx = null; acList = []; acHot = -1; }
// Where the caret is drawn: the same letter in the layer under the text.
function plainCaretRect(at, root = plainBack) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n = 0, node;
  while ((node = w.nextNode())) {
    const l = node.nodeValue.length;
    if (n + l >= at) {
      const r = document.createRange();
      const o = at - n;
      if (o > 0 && node.nodeValue[o - 1] !== "\n") { r.setStart(node, o - 1); r.setEnd(node, o); const b = r.getBoundingClientRect(); return { left: b.right, right: b.right, top: b.top, bottom: b.bottom }; }
      r.setStart(node, o); r.setEnd(node, o);
      const b = r.getBoundingClientRect();
      if (b.height) return b;
    }
    n += l;
  }
  return root.getBoundingClientRect();
}
const acContext = () => (view === "text" ? (document.activeElement === plain ? plainContext() : null) : richContext());
async function acUpdate() {
  const ctx = acContext();
  const key = ctx && `${ctx.want}:${ctx.from}`;
  // Shut with Esc, it stays shut while that mark is typed in; a mark typed anew opens it again.
  if (!ctx) acShut = null;
  if (!ctx || key === acShut) { acHide(); return; }
  acShut = null;
  const seq = ++acSeq;
  const list = await acCandidates(ctx);
  if (seq !== acSeq) return;
  if (!list.length) { acHide(); return; }
  const same = acCtx && acCtx.want === ctx.want && acCtx.from === ctx.from;
  acCtx = ctx;
  acList = list.slice(0, 40);
  acHot = ctx.q ? 0 : same && acHot < acList.length ? acHot : -1;
  acEl.textContent = "";
  // Three to a row, three rows in sight, the rest below.
  acEl.classList.toggle("wide", acList.length > 3);
  acList.forEach((c, k) => {
    const b = el("div", "ac-item" + (k === acHot ? " hot" : ""));
    if (c.name) b.appendChild(avatar(c.name));
    else { const d = el("span", "ac-dot"); d.style.background = groupDot(c.group); b.appendChild(d); }
    b.appendChild(el("span", "ac-label", c.label));
    b.onmousedown = e => { e.preventDefault(); acPick(k); };
    acEl.appendChild(b);
  });
  acEl.hidden = false;
  const r = ctx.t ? plainCaretRect(ctx.from, ctx.t) : plainCaretRect(ctx.from);
  const h = acEl.offsetHeight, w = acEl.offsetWidth;
  // Its middle over the caret.
  const caret = ctx.t ? plainCaretRect(ctx.at, ctx.t) : plainCaretRect(ctx.at);
  acEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, caret.left - w / 2)) + "px";
  if (!same) acEl.scrollTop = 0;
  acPaintHot();
  // Above the line: under the caret is where the system's own conversion window opens.
  acEl.style.top = (r.top - 4 - h < 0 ? r.bottom + 4 : r.top - 4 - h) + "px";
}
function acPaintHot() {
  [...acEl.children].forEach((b, k) => b.classList.toggle("hot", k === acHot));
  if (acEl.children[acHot]) acEl.children[acHot].scrollIntoView({ block: "nearest" });
}
// Taken: the typed part becomes the name or label; a bracket is closed (once: one already there
// is stepped over), and a line's head gets the space before its words.
function acPick(k) {
  // What was typed since the list was made goes too: an answer may be slower than the hand.
  const now = acContext(), ctx = now && acCtx && now.want === acCtx.want && now.from === acCtx.from ? now : acCtx, c = acList[k];
  if (!ctx || !c) return;
  acHide();
  (ctx.t || plain).focus();
  const after = ctx.after;
  let put = c.label, end = ctx.at;
  if (ctx.want === "name") {
    if (!after || !(SPACE(after[0]) || after[0] === "\t" || OPEN(after[0]))) put += " ";
  } else {
    const shut = CLOSE(after[0]);
    if (shut) end += 1;
    put += ")";
    // After a line's head and after a sound, a space (one already there is kept).
    if (ctx.head || ctx.want === "sound") { const nx = after[shut ? 1 : 0]; if (nx && SPACE(nx)) end += 1; put += nx === "　" ? "　" : " "; }
  }
  if (ctx.t) {
    const at = n => { placeCaret(ctx.t, n); return getSelection().getRangeAt(0).cloneRange(); };
    const to = at(end), r = at(ctx.from);
    r.setEnd(to.endContainer, to.endOffset);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  } else plain.setSelectionRange(ctx.from, end);
  // Through the text's own typing, so its own undo (Ctrl+Z) takes it back.
  document.execCommand("insertText", false, put);
  acShut = null;
}
// ← → that went from column to column in the list, not along the line.
const acAte = e => (e.key === "ArrowLeft" || e.key === "ArrowRight") && !acEl.hidden && acHot >= 0;
function acKey(e) {
  if (acEl.hidden || e.isComposing || e.keyCode === 229) return;
  const n = acList.length;
  // Read as text is, along each row and then down: ↑↓ a row, ←→ along it once one is lit, Tab and
  // Shift+Tab through them all. ↓ stops at the last row, ↑ above the first lights none.
  const cols = n > 3 ? 3 : 1;
  const go = k => { e.preventDefault(); e.stopPropagation(); acHot = k; acPaintHot(); };
  if (e.key === "Tab") go(acHot < 0 ? (e.shiftKey ? n - 1 : 0) : (acHot + (e.shiftKey ? -1 : 1) + n) % n);
  else if (e.key === "ArrowDown") go(acHot < 0 ? 0 : acHot + cols < n ? acHot + cols : acHot);
  else if (e.key === "ArrowUp") go(acHot < 0 ? 0 : acHot - cols >= 0 ? acHot - cols : -1);
  else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && acHot >= 0) {
    const k = acHot + (e.key === "ArrowRight" ? 1 : -1);
    go(k >= 0 && k < n && Math.floor(k / cols) === Math.floor(acHot / cols) ? k : acHot);
  } else if (e.key === "Enter" && acHot >= 0) {
    e.preventDefault();
    e.stopPropagation();
    acPick(Math.max(0, acHot));
  } else if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    acShut = acCtx ? `${acCtx.want}:${acCtx.from}` : null;
    acHide();
  } else if (e.key === "Enter") acHide();
}
plain.addEventListener("keydown", acKey, true);
editor.addEventListener("keydown", acKey, true);
plain.addEventListener("input", acUpdate);
editor.addEventListener("input", acUpdate);
editor.addEventListener("compositionend", () => setTimeout(acUpdate));
editor.addEventListener("keyup", e => { if (["ArrowLeft", "ArrowRight", "Home", "End", "Backspace", "Delete"].includes(e.key) && !acAte(e)) acUpdate(); });
editor.addEventListener("mouseup", () => setTimeout(acUpdate));
editor.addEventListener("focusout", () => setTimeout(() => { if (view === "rich" && !editor.contains(document.activeElement)) acHide(); }));
document.addEventListener("scroll", e => { if (view === "rich" && e.target !== acEl && !acEl.hidden) acHide(); }, true);
plain.addEventListener("keyup", e => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) && !acAte(e)) acUpdate(); });
plain.addEventListener("mouseup", () => setTimeout(acUpdate));
plain.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== plain) acHide(); }));
plainWrap.addEventListener("scroll", acHide);
plain.addEventListener("blur", savePlain);
// The line being read stays the one in front, from one view to the other: the line with the caret,
// or else the first line in sight.
function lineInSight() {
  const f = focusedIndex();
  if (f !== null) return f;
  const top = editor.getBoundingClientRect().top;
  const i = rows.findIndex(r => r.el.getBoundingClientRect().bottom > top + 8);
  return Math.max(0, i);
}
async function setView(v) {
  if (v === view && (v === "rich" ? plainWrap.hidden : !plainWrap.hidden)) { paintView(); return; }
  hideEdges();
  const line = v === "text" ? lineInSight() : plain.value.slice(0, plain.selectionStart).split("\n").length - 1;
  if (v === "text") {
    for (const r of rows) commitRow(r);
    await saving;
    if (document.activeElement && editor.contains(document.activeElement)) document.activeElement.blur();
    setPlain();
  } else {
    await savePlain();
    await refresh(true);
  }
  view = v;
  localStorage.setItem("cue-view", v);
  paintView();
  if (v === "text") {
    paintPlain();
    const lines = plain.value.split("\n");
    const at = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
    plain.focus({ preventScroll: true });
    plain.setSelectionRange(at, at);
    const ln = plainBack.querySelectorAll(".ln")[line];
    plainWrap.scrollTop = ln ? ln.offsetTop - 80 : 0;
  } else if (rows[line]) {
    rows[line].el.scrollIntoView({ block: "center" });
    placeHead(rows[line]);
  }
}
function paintView() {
  editor.hidden = view === "text";
  $("scrollbar").hidden = view === "text";
  plainWrap.hidden = view !== "text";
  paintChoice($("view"), "view", view);
}
for (const b of document.querySelectorAll("#view button")) {
  // Pressing it leaves the caret where it is, so the line being written is the one shown next.
  b.onmousedown = e => e.preventDefault();
}
onChoice($("view"), "view", setView);
// The view last used comes back once the script is loaded, before anything is shown.
async function firstView() {
  if (view === "text") { view = "rich"; await setView("text"); } else paintView();
  viewReady = true;
  // The choices were set while hidden, without their move; they are shown as they are.
  void document.body.offsetWidth;
  document.body.classList.remove("loading");
}

// ---------- the note under the hand ----------
// What an element's title says, drawn in the app's own way: shown only to the hand resting on it,
// a moment later, and gone at once when the hand moves on, presses or a key is pressed.
const tipEl = document.createElement("div");
tipEl.id = "tip";
tipEl.hidden = true;
document.body.appendChild(tipEl);
let tipOn = null, tipTimer = 0, tipGone = 0;
function hideTip() { if (!tipEl.hidden) tipGone = performance.now(); clearTimeout(tipTimer); tipTimer = 0; tipOn = null; tipEl.classList.remove("show"); tipEl.hidden = true; }
// Shown under rect (over it when there is no room below; on the timeline over it first), after a
// moment unless now, or unless another note went just now (passing along a row of buttons).
function showTip(key, rect, text, now, above) {
  if (tipOn === key) return;
  hideTip();
  tipOn = key;
  const put = () => {
    if (tipOn !== key) return;
    if (MAC) text = text.replace("Ctrl+Y", "Shift+Cmd+Z").replace("Ctrl+", "Cmd+").replace("Alt+", "Option+");
    // "Name (Key)": the key drawn after the words as a faint mark.
    const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(text);
    const isKey = m && m[2].split(/, |\+/).every(k => k.length === 1 || /^(Ctrl|Shift|Alt|Option|Cmd|Space|Del|Esc|Enter|Tab|Drag|Wheel|Click|Double-click)$/.test(k));
    tipEl.textContent = isKey ? m[1] : text;
    if (isKey) tipEl.appendChild(el("span", "tip-k", m[2]));
    tipEl.hidden = false;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    tipEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, rect.left + rect.width / 2 - w / 2)) + "px";
    const up = above ? rect.top - 12 - h >= 6 : rect.bottom + 12 + h > innerHeight;
    tipEl.style.top = (up ? rect.top - 12 - h : rect.bottom + 12) + "px";
    requestAnimationFrame(() => tipEl.classList.add("show"));
  };
  if (now || performance.now() - tipGone < 300) put(); else tipTimer = setTimeout(put, 800);
}
document.addEventListener("mouseover", e => {
  const t = e.target.closest && e.target.closest("[title], [data-tip]");
  if (t && t.title) { t.dataset.tip = t.title; t.removeAttribute("title"); }
  if (t === tipOn) return;
  if (!t || !t.dataset.tip) { if (!(tipOn && tipOn.plain)) hideTip(); return; }
  showTip(t, t.getBoundingClientRect(), t.dataset.tip, false, !!t.closest("#timeline"));
});
for (const ev of ["mousedown", "keydown", "wheel", "blur"]) addEventListener(ev, hideTip, true);
document.addEventListener("mouseleave", hideTip);

// ---------- the guides, shown again from 設定 ----------
// One over the sample script at the very first start, one on the persona pages when they are first come to.
// Each step asks for one thing, done on the page itself, and goes on when it is done. One that cannot
// be done now is passed over.
// guideHalf: the first of a step's two parts is done.
let guideAt = -1, guideFrom = null, guideRow = null, guideHalf = false, guideChose = false;
const spoken = () => rows.map(r => ({ r, p: parseRaw(readRow(r)) })).filter(x => x.p.kind === "dialogue");
const wordsOf = x => plainWords(x.p.body).trim();
const guideNow = xs => ({
  words: new Set(xs.map(wordsOf)), count: xs.length, written: xs.filter(wordsOf).length,
  who: xs.map(x => x.p.speaker).join("|"), line: xs.map(x => x.p.acting || "").join("|"),
  part: xs.map(x => pieces(x.p.body).filter(q => q.t === "range").map(q => q.acting).join()).join("|"),
  fillers: xs.flatMap(x => pieces(x.p.body)).filter(q => q.t === "point").length,
  gaps: layoutTimeline().map(x => [x.gap, x.at]).join(),
});
const guideDid = what => guideNow(spoken())[what] !== guideFrom[what];
const rewritten = () => spoken().find(x => wordsOf(x) && !guideFrom.words.has(wordsOf(x)));
const guideTakes = (row = guideRow) => { const l = row && lineState(rows.indexOf(row)); return l && l.takes.some(Boolean); };
// The hand has stopped writing.
const rested = () => performance.now() - guideStill > 1500;
const asking = () => selbar.classList.contains("asking") || !$("pop").hidden;
// Clear of the window that opens under what is pressed.
const besideWindow = () => (asking() ? "above" : "below");
const GUIDE = [
  { at: () => $("tl-play"), side: "above", pass: () => !layoutTimeline().some(x => x.url),
    say: () => scene ? T`再生しています。下のタイムラインには、声が話す順に並んでいます。` : T`まず、全部を聴いてみましょう。ここを押してください。`,
    done: () => { if (scene) guideHalf = true; return guideHalf && !scene; } },
  { typed: true, at: () => guideRow.el.querySelector(".text"),
    say: () => rewritten() && !state.auto ? T`声を作りましょう。${state.health.loaded ? "" : T`最初の1回だけ、約2GBをダウンロードします。`}` : T`このセリフを押して、好きな言葉に書きかえてください。`,
    act: () => (rewritten() && !state.auto ? [T`声を作る`, async () => { for (const r of rows) commitRow(r); await saving; await api("POST", "/api/auto", { on: true }); }] : null),
    done: () => { const x = rewritten(); if (x) guideRow = x.r; return x && state.auto; } },
  { at: () => guideRow.el.querySelector(".who"), side: besideWindow,
    say: () => asking() ? T`話す人を選んでください。` : T`話す人を変えてみましょう。名前を押してください。`,
    done: () => !asking() && guideDid("who") },
  { at: () => guideRow.el.querySelector(".lineact"), side: besideWindow,
    say: () => asking() ? T`言い方を選んでください。` : T`セリフ全体の言い方を変えてみましょう。ここを押してください。`,
    done: () => !asking() && guideDid("line") },
  { drag: true, at: () => guideRow.el.querySelector(".text"), side: besideWindow,
    say: () => guideDid("part") ? T`付きました。ほかの場所を押すと、一覧が閉じます。` : asking() ? T`言い方を選んでください。`
      : selbar.hidden ? T`一部だけ変えることもできます。お手本のように、押したまま文字をなぞってください。` : T`上に出た「演技」を押してください。`,
    done: () => selbar.hidden && guideDid("part") },
  { typed: true, at: () => (rows[focusedIndex()] || (asking() && selTarget ? selTarget.row : guideRow)).el.querySelector(".text"), side: besideWindow,
    say: () => asking() ? T`入れたいものを選んでください。` : guideHalf ? T`セリフの終わりに出る「＋」を押すと、ため息や笑いなどのフィラーを入れられます。`
      : spoken().length > guideFrom.count ? T`続きのセリフを書いてください。` : T`行を足しましょう。セリフの終わりで Enter を押してください。`,
    done: () => { if (rested() && spoken().filter(wordsOf).length > guideFrom.written) guideHalf = true; return !asking() && guideDid("fillers"); } },
  // With no voice asked for, a line that came with one is there to be heard.
  { at: () => guideRow.el.querySelector(".side"), align: "right", prep: true, press: ".cell.ready",
    pass: () => { if (!state.auto && !guideTakes()) guideRow = rows.find(guideTakes) || guideRow; return !state.auto && !guideTakes(); },
    say: () => guideTakes() ? T`${state.auto ? T`声ができました。` : ""}数字にカーソルをのせると、その声を聴けます。気に入った数字を押してください。`
      : (lineState(rows.indexOf(guideRow)) || {}).again && !state.health.preparing ? T`声を作れませんでした。「!」を押すと、もう一度試します。`
      : (lineState(rows.indexOf(guideRow)) || {}).error ? T`声を作れませんでした。` : T`声を作っています。`,
    done: () => guideChose },
  { at: () => clipEls.get(`l${guideRow.id}`), side: "above",
    say: () => T`この行の声は、タイムラインではここにあります。左右にドラッグすると、前のセリフとの間を変えられます。`,
    done: () => guideDid("gaps") },
  { at: () => $("export"), align: "right", say: () => T`ガイドはここまでです。できあがった音声は、「書き出し」からファイルに保存できます。新しい声を作るときは、左の「ペルソナ」を開いてください。` },
];
const onPersonas = () => /^#\/(people|person\/)/.test(location.hash);
const hasVoices = () => person && (person.generating > 0 || person.candidates.some(c => c.seed !== person.chosen));
// As it is seen: while others are made in its place, the one put on is not there.
const chosenVoice = () => person && wornBy(person) && $("p-cands").querySelector(".say.on");
const firstLoad = () => (state.health.loaded ? "" : T`最初の1回だけ、約2GBをダウンロードします。`);
// A new persona is made, given a voice, and told where that is changed. What only the reader can
// decide (hand) has no 次へ.
const makes = { at: () => $("p-how").parentElement, till: () => ($("p-error").textContent ? $("p-error") : $("p-how")).parentElement };
// The voices and the lines they speak are seen together: the box stands in the empty column beside
// them, or, where there is none, over the reader's own line, which is not needed yet.
const besideLines = () => $("p-hear").getBoundingClientRect().left - $("view-person").getBoundingClientRect().left > 330;
const picks = { hand: true, till: () => $("p-lines"), near: () => $(besideLines() ? "p-hear" : "p-own"), side: () => (besideLines() ? "left" : "over") };
const VOICE_GUIDE = [
  { at: () => $("tiles").querySelector(".add"), pass: () => location.hash.startsWith("#/person/"),
    say: () => T`ペルソナは、セリフを話す人です。1人作ってみましょう。「新しいペルソナ」を押してください。`,
    go: () => newPerson(), done: () => !$("view-person").hidden },
  { at: () => person && casting(person) && $("p-name"), pass: () => document.activeElement !== $("p-name"),
    say: () => T`名前を付けて、Enter を押してください。`,
    go: () => $("p-name").blur(), done: () => document.activeElement !== $("p-name") },
  { ...makes, press: "#p-how [data-how]", pass: () => hasVoices() || makeError || person && person.error,
    say: () => T`声の作り方は2つあります。どんな声かを文章で書く方法と、録音した声をまねる方法（ボイスクローン）です。どちらかを選んでください。`,
    done: () => guideChose || hasVoices() || $("p-caption").value !== guideFrom.caption },
  { ...makes, hand: true, pass: hasVoices,
    say: () => ($("p-by-audio").inert ? T`性別や年齢、声の高さや響きを書いて、「声を作る」を押してください。たとえば「二十代の女性の声。やや高めで、明るく澄んだ声質。」のように書きます。` : T`録音を入れてください。その人の声で、どんなセリフも話せるようになります。自分の声か、使う許可のある声を使ってください。`) + firstLoad(),
    done: hasVoices },
  { ...picks, at: () => hasVoices() && $("p-cands"), prep: true,
    say: () => { const n = $("p-cands").querySelectorAll(".say").length, order = T`「候補が話すセリフ」を上から順に話します。`; return !n ? T`声を作っています。できた声は、${order}` : n > 1 || person.generating ? T`声ができました。どの声も、${order}聴きくらべて、気に入った声を押してください。` : T`声ができました。押すと、${order}`; },
    done: chosenVoice },
  { ...picks, at: () => (taking || chosenVoice()) && $("p-cands"),
    say: () => T`この声でよければ、「${person.name}の声にする」を押してください。`,
    done: () => !casting(person) && person.voice_url !== guideFrom.voice && $("p-change").offsetParent },
  { at: () => $("p-change"), say: () => T`${person.name}の声が決まりました。あとで変えたくなったら、ここから変えられます。` },
];
let steps = GUIDE;
document.addEventListener("click", e => { const s = steps[guideAt]; if (s && s.press && e.target.closest(s.press)) guideChose = true; }, true);
function paintGuide() {
  const s = steps[guideAt], box = $("guide"), say = s.say(), act = s.act && s.act();
  const now = `${guideAt} ${say}`;
  if (box.dataset.now === now) return;
  box.dataset.now = now;
  box.textContent = "";
  box.append(el("div", "g-say", say));
  if (s.prep) { const p = el("div", "prep"); p.id = "g-prep"; box.appendChild(p); }
  const foot = el("div", "g-foot"), last = guideAt === steps.length - 1;
  const button = (cls, label, fn) => { const b = el("button", cls, label); b.onclick = fn; foot.appendChild(b); };
  foot.append(el("span", "g-n", last ? "" : `${guideAt + 1} / ${steps.length - 1}`));
  if (last) button("btn small main", T`閉じる`, endGuide);
  else {
    button("g-skip", T`ガイドを終える`, endGuide);
    if (!s.hand) button("btn small", T`次へ`, s.go || (() => stepGuide(guideAt + 1)));
    if (act) button("btn small main", act[0], act[1]);
  }
  box.appendChild(foot);
}
const guideFirst = () => (spoken().find(x => !x.p.acting && wordsOf(x)) || spoken()[0] || { r: rows[0] }).r;
function stepGuide(n) {
  while (steps[n].pass && steps[n].pass()) n++;
  guideAt = n;
  guideFrom = steps === GUIDE ? guideNow(spoken()) : { caption: $("p-caption").value, voice: person && person.voice_url };
  guideHalf = guideChose = false;
}
// How letters are chosen, shown on the line itself: a hand goes over a few of them, again and again,
// until the reader's own does.
function showDrag(t) {
  const place = dragAt(t);
  // Hidden only when there is nothing to show: put away and back at each frame, they flicker.
  for (const id of ["guide-hand", "guide-mark"]) if ($(id).hidden !== !place) $(id).hidden = !place;
  if (!place) return;
  const { from, x, seen } = place;
  Object.assign($("guide-mark").style, { left: `${from.left}px`, top: `${from.top}px`, width: `${x - from.left}px`, height: `${from.height}px`, opacity: seen });
  Object.assign($("guide-hand").style, { left: `${x - 3}px`, top: `${from.top + from.height * .55}px`, opacity: seen });
}
function dragAt(t) {
  const N = 5;
  const text = guideAt >= 0 && steps[guideAt].drag && selbar.hidden && !guideDid("part") ? guideRow.el.querySelector(".text") : null;
  if (!text || !text.offsetParent || text.matches(":active")) return null;
  const src = srcBody(guideRow);
  let a = headLen(src);
  while (a + N <= src.length && !canTake(src, a, a + N).acting) a++;
  if (a + N > src.length) return null;
  const letter = k => (text.dataset.rendered ? text.querySelector(`.c[data-k="${k}"]`) : rangeAt(text, k, k + 1));
  const [from, to] = [letter(a), letter(a + N - 1)].map(x => x && x.getBoundingClientRect());
  if (!from || !to || to.top > from.bottom) return null;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const part = (a, b) => Math.max(0, Math.min(1, (t % 3000 - a) / (b - a)));
  // Comes in, goes over the letters, stays a while, and goes out before it starts again.
  return { from, x: from.left + (to.right - from.left) * (still ? 1 : part(500, 1600)), seen: still ? 1 : Math.min(part(0, 250), 1 - part(2650, 3000)) };
}
// Rows are drawn again as takes come in, so the thing told of is found anew at each frame.
let guideText = "", guideStill = 0;
let guideFrame = 0;
function followGuide(t) {
  if (guideAt < 0) return;
  if (steps === GUIDE) {
    guideFrame = requestAnimationFrame(followGuide);
    if (!rows.length) return;
    if (!rows.includes(guideRow)) guideRow = guideFirst();
  } else {
    const box = $("guide"), done = steps[guideAt].done, seen = () => { const e = steps[guideAt].at(); return e && e.offsetParent; };
    if (!box.hidden && done && done()) stepGuide(guideAt + 1);
    // Left for another page: it is told from the start the next time, unless all was done.
    if (guideAt === steps.length - 1 && !seen()) { endGuide(); return; }
    if (!onPersonas()) { if (fromScript && changing === false) endGuide(); else hideGuide(); return; }
    guideFrame = requestAnimationFrame(followGuide);
    // Gone back a page, or the page is not in yet: it goes on from what is there.
    if (box.hidden || !seen()) stepGuide(0);
    box.hidden = $("guide-spot").hidden = !seen();
    if (box.hidden) return;
  }
  // Not in the middle of a word: a step of writing is done once the hand has stopped.
  const text = currentText();
  if (text !== guideText) { guideText = text; guideStill = t; }
  const s = steps[guideAt];
  if (steps === GUIDE && s.done && s.done() && (!s.typed || rested())) stepGuide(guideAt + 1);
  paintGuide();
  showDrag(t);
  // Its name and its place for acting are there to be pressed, though the hand is not on the line.
  const row = steps === GUIDE ? guideRow.el : null;
  document.querySelectorAll(".row.guided").forEach(e => { if (e !== row) e.classList.remove("guided"); });
  if (row) row.classList.add("guided");
  const { at, till, near, side, align } = steps[guideAt], box = $("guide"), spot = $("guide-spot"), on = at();
  let r = on && on.offsetParent ? on.getBoundingClientRect() : null;
  if (r && till) { const q = till().getBoundingClientRect(); r = { left: r.left, top: r.top, right: Math.max(r.right, q.right), bottom: q.bottom }; }
  // While the script is read aloud, all of it is there to be followed.
  spot.classList.toggle("none", !r || !!scene);
  // Another page is open: the words stand in the middle.
  const c = r || { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 2, bottom: innerHeight / 2 };
  const pad = r ? 6 : 0;
  Object.assign(spot.style, { left: `${c.left - pad}px`, top: `${c.top - pad}px`, width: `${c.right - c.left + pad * 2}px`, height: `${c.bottom - c.top + pad * 2}px` });
  if ($("g-prep")) paintPrep($("g-prep"), state.health);
  const to = typeof side === "function" ? side() : side, stand = `${guideAt} ${to}`;
  place(box, near ? near().getBoundingClientRect() : c, { side: to, align, gap: near ? 20 : 14 });
  if (box.dataset.stand !== stand) { if (r) for (const e of [till && till(), on]) if (e) e.scrollIntoView({ block: "nearest" }); box.dataset.stand = stand; box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" }); }
}
function hideGuide() {
  guideAt = -1;
  $("guide").hidden = $("guide-spot").hidden = $("guide-hand").hidden = $("guide-mark").hidden = true;
  document.querySelectorAll(".row.guided").forEach(e => e.classList.remove("guided"));
}
function endGuide() {
  hideGuide();
  if (steps === VOICE_GUIDE) voiceGuideDue = false;
  send("PATCH", "/api/settings", { [steps === GUIDE ? "guide" : "guide_voice"]: false });
}
async function startGuide() {
  if (!$("view-settings").hidden) closeSettings();
  await openScript(T`321CUEへようこそ！`, true);
  if (view !== "rich") await setView("rich");
  guideRow = guideFirst();
  runGuide(GUIDE);
}
function runGuide(which) {
  steps = which;
  $("guide").hidden = $("guide-spot").hidden = false;
  stepGuide(0);
  cancelAnimationFrame(guideFrame);
  guideFrame = requestAnimationFrame(followGuide);
}
// The first time on the persona pages. Not over the other guide, unless that has said all it has.
let voiceGuideDue = false;
function offerVoiceGuide() {
  if (!voiceGuideDue || !onPersonas()) return;
  if (guideAt >= 0) { if (steps !== GUIDE || guideAt < GUIDE.length - 1) return; endGuide(); }
  runGuide(VOICE_GUIDE);
}
addEventListener("hashchange", offerVoiceGuide);
$("set-guide").onclick = startGuide;
$("set-guide-voice").onclick = () => { closeSettings(); location.hash = "#/people"; runGuide(VOICE_GUIDE); };
scriptsFirst.then(async () => {
  const c = await loadSettings();
  if (!c) return;
  voiceGuideDue = c.guide_voice;
  if (c.guide) startGuide(); else offerVoiceGuide();
});
