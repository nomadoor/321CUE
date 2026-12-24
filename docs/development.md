# Development

321CUE is a server written in Rust and a page in `web/` (JavaScript). The files of the page are built into the program.

## Running

```bash
cargo run --release -- ~/scripts/episode1.txt
```

Open `http://127.0.0.1:3210/` in a browser. The script is created if it does not exist. This works on Linux too.

With `--backend mock` you can try the app with no GPU and no model to download. Add `?mute=1` to the URL to keep it silent.

## Tests

```bash
cargo test
```

This also checks that every word on the page has its English translation (Node.js is needed).

## Building for Windows

Build on Linux with [cargo-zigbuild](https://github.com/rust-cross/cargo-zigbuild) and zig.

```bash
rustup target add x86_64-pc-windows-gnu
RUSTFLAGS="--remap-path-prefix=$HOME=" cargo zigbuild --release --locked --target x86_64-pc-windows-gnu
python3 tools/windows/zip.py
```

This makes `target/321CUE-windows.zip`.

## Building for Mac

Build on a Mac with Apple silicon.

```bash
rustup target add aarch64-apple-darwin
tools/mac/app.sh
```

This makes `target/mac/321CUE-mac.zip`.

## The website

It is in `site/`. Build it again after changing anything in `site/` or `web/`.

```bash
python3 site/build.py
```

## Third-party licenses

Make [THIRD_PARTY.txt](../THIRD_PARTY.txt) again after changing the dependencies.

```bash
python3 tools/licenses.py
```
