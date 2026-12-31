fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/glass.m");
        cc::Build::new()
            .file("src/glass.m")
            .flag("-fobjc-arc")
            .compile("bonsai_glass");
        println!("cargo:rustc-link-lib=framework=AppKit");
    }
    tauri_build::build()
}
