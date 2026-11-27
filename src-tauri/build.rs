//! Build script for the Rust core.
//!
//! Tauri needs this step: it reads `tauri.conf.json` and the `capabilities/` folder at compile
//! time and generates the code that `tauri::generate_context!()` in `lib.rs` expands to.

fn main() {
    tauri_build::build()
}
