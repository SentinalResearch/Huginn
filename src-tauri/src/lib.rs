//! Rust core of the learning-first editor: wires our modules into the Tauri app.
//!
//! What lives here: only the wiring. Each feature is its own module with its own README:
//! - `files`    - list folders, read and save files (README: src/modules/files/README.md)
//! - `git`      - git status for the file tree   (README: src/modules/git/README.md)
//! - `terminal` - real shell sessions             (README: src/modules/terminal/README.md)
//!
//! Every function marked `#[tauri::command]` in those modules is callable from the UI with
//! `invoke("<name>", {...})`. A command only works if it is listed in `generate_handler!` below.

pub mod files;
pub mod git;
pub mod terminal;

/// Builds and starts the desktop app. Blocks until the last window closes.
///
/// Panics if Tauri cannot start (for example a broken `tauri.conf.json`), because the app
/// cannot do anything useful without its window.
pub fn run() {
    tauri::Builder::default()
        // Native "Open Folder" dialog, used by the UI's Open Folder button.
        .plugin(tauri_plugin_dialog::init())
        // Shared state: the open terminal sessions, looked up by id in each terminal command.
        .manage(terminal::TerminalSessions::default())
        .invoke_handler(tauri::generate_handler![
            files::list_dir,
            files::read_file,
            files::write_file,
            git::git_status,
            terminal::terminal_open,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_close,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start the Learn Editor app");
}
