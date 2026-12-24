# 開発

321CUEは、Rustのサーバーと、`web/` にある画面（JavaScript）でできています。画面のファイルは、ビルドするときに実行ファイルへ組み込まれます。

## 動かす

```bash
cargo run --release -- ~/scripts/第1話.txt
```

起動したら、ブラウザで `http://127.0.0.1:3210/` を開いてください。指定した台本がなければ、新しく作られます。Linuxでも動きます。

`--backend mock` を付けると、GPUやモデルのダウンロードなしで画面を試せます。音を出したくないときは、URLに `?mute=1` を付けてください。

## テスト

```bash
cargo test
```

画面の言葉に英語の訳がそろっているかどうかも、ここで確かめています。そのため、Node.jsが必要です。

## Windows用に組み立てる

Linux上で、[cargo-zigbuild](https://github.com/rust-cross/cargo-zigbuild) とzigを使って組み立てます。

```bash
rustup target add x86_64-pc-windows-gnu
RUSTFLAGS="--remap-path-prefix=$HOME=" cargo zigbuild --release --locked --target x86_64-pc-windows-gnu
python3 tools/windows/zip.py
```

`target/321CUE-windows.zip` ができます。

## Mac用に組み立てる

Apple SiliconのMacで組み立てます。

```bash
rustup target add aarch64-apple-darwin
tools/mac/app.sh
```

`target/mac/321CUE-mac.zip` ができます。

## サイト

サイトは `site/` にあります。`site/` や `web/` を変えたあとは、次のコマンドで作り直してください。

```bash
python3 site/build.py
```

## 部品のライセンス

使っている部品を変えたあとは、次のコマンドで [THIRD_PARTY.txt](../../THIRD_PARTY.txt) を作り直してください。

```bash
python3 tools/licenses.py
```
