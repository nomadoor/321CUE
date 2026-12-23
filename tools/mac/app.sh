#!/bin/sh
# Mac で 321CUE.app を組み立て、渡せる形（zip）にする。できたものは target/mac に置く。
set -eu
cd "$(dirname "$0")/../.."
# speech.cpp の Mac 版が動く、いちばん古い macOS に合わせる。
export MACOSX_DEPLOYMENT_TARGET=15.0
cargo build --release --locked --target-dir target --target aarch64-apple-darwin
version=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
out=target/mac
app=$out/321CUE.app
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp target/aarch64-apple-darwin/release/321cue "$app/Contents/MacOS/"
cp tools/mac/321cue.icns LICENSE THIRD_PARTY.txt "$app/Contents/Resources/"
sed -e "s/VERSION/$version/" -e "s/MINIMUM/$MACOSX_DEPLOYMENT_TARGET/" tools/mac/Info.plist > "$app/Contents/Info.plist"
plutil -lint "$app/Contents/Info.plist"
# 開発者の署名はない。印だけの署名（ad-hoc）がないと、Apple Silicon では動かない。
codesign --force --sign - "$app"
codesign --verify --strict "$app"
ditto -c -k --keepParent "$app" "$out/321CUE-mac.zip"
echo "$out/321CUE-mac.zip"
