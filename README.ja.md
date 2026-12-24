# 321CUE

[![English](https://img.shields.io/badge/lang-English-blue)](README.md) [![日本語](https://img.shields.io/badge/lang-%E6%97%A5%E6%9C%AC%E8%AA%9E-red)](README.ja.md)

[<img src="docs/images/site-ja.png" alt="321CUE、書いたセリフがすぐ声になる台本エディタ。行ごとに話す人、演技、セリフ、4つのテイクが並び、下のタイムラインに声が並んでいる">](https://nomadoor.github.io/321CUE/)

ボイスドラマやナレーションを作るための音声合成ソフトです。言い方が気に入らないときは、言葉や演技を直せば、その行だけがすぐ新しい声に変わります。

インストールしなくても、[サイト](https://nomadoor.github.io/321CUE/)で実際に操作しながら声を聴けます。

- 1行書くたびに声が4つできるので、聴きくらべて気に入ったものを選べます
- 行全体にもセリフの一部にも「怒って」「ささやき」のような演技をつけられ、笑い声やため息を入れることもできます
- 登場人物の声は、どんな声かを説明する文章からも、録音した音声からも作れます
- タイムラインで間を整えたら、音声（WAV）だけでなく、字幕（SRT）や動画編集ソフト用のタイムライン（FCPXML、OTIO）も書き出せます
- 台本はただのテキストファイルで、MCPにも対応しているため、AIエージェントと一緒に書くこともできます
- 声は、内蔵の [speech.cpp](https://github.com/nyosegawa/speech.cpp) を使って自分のパソコンの中で作ります。モデルは、現在は [Irodori-TTS](https://github.com/Aratako/Irodori-TTS) のみ対応しています

## インストール

### Windows

1. [321CUE-windows.zip](https://github.com/nomadoor/321CUE/releases/latest/download/321CUE-windows.zip) をダウンロードし、右クリックして「すべて展開」する
2. 中の `install.cmd` をダブルクリックする
3. 「WindowsによってPCが保護されました」と出たら、「詳細情報」、「実行」の順に押す

### Mac（M1以降、macOS 15以降）

1. [321CUE-mac.zip](https://github.com/nomadoor/321CUE/releases/latest/download/321CUE-mac.zip) をダウンロードして展開し、`321CUE.app` を「アプリケーション」に入れる
2. ダブルクリックし、開けないという警告が出たら閉じる
3. 「システム設定」の「プライバシーとセキュリティ」で、321CUEの「このまま開く」を押す

警告が表示されるのは、開発者の署名を付けていないためです。

初めて開くときに約500MB、初めて声を作るときに約1.7GBのデータを自動でダウンロードします。GPUがなくても動きますが、声を作るのに時間がかかります。

## 詳しい説明

- [台本の書き方](docs/ja/script.md)
- [リファレンス](docs/ja/reference.md)：キー操作、AIエージェントのつなぎ方、ファイルの場所、モデル、起動オプション
- [開発](docs/ja/development.md)：ソースからの動かし方と組み立て方

## ライセンス

[MIT](LICENSE)
