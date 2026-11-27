//! Program entry point for the desktop app.
//!
//! Kept tiny on purpose: all real work lives in the library (`lib.rs`) so it can be tested
//! without starting a window. This file only starts the app.

// On release builds, stop Windows from opening an extra console window. No effect on macOS.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    learn_editor_lib::run()
}
