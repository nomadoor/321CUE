/// The program's own icon on Windows. `icon.o` is made from `321cue.ico` with
/// `zig rc /:output-format coff /fo icon.o icon.rc`, where icon.rc says `1 ICON "321cue.ico"`.
fn main() {
    println!("cargo:rerun-if-changed=tools/windows/icon.o");
    if std::env::var("CARGO_CFG_TARGET_OS").is_ok_and(|os| os == "windows") {
        println!("cargo:rustc-link-arg-bins={}/tools/windows/icon.o", std::env::var("CARGO_MANIFEST_DIR").unwrap());
    }
}
