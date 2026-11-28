//! Rust core of the learning-first editor: wires our modules into the Tauri app.
//!
//! What lives here: only the wiring. Each feature is its own module with its own README:
//! - `files`    - list folders, read and save files (README: src/modules/files/README.md)
//! - `git`      - git status, changes and commits (README: src/modules/git/README.md)
//! - `checks`   - runs pytest and Ruff             (README: src/modules/checks/README.md)
//! - `terminal` - real shell sessions             (README: src/modules/terminal/README.md)
//! - `project_setup` - new projects and environments (README: src/modules/project_setup/README.md)
//! - `sessions` - saved chats, tabs and work time  (README: src/modules/sessions/README.md)
//! - `model_client`, `model_stream`, `model_server`, `model_settings` - local models: calls,
//!   streamed answers, loading and unloading, and saved settings
//!                                                (README: src/modules/model_settings/README.md)
//!
//! Every function marked `#[tauri::command]` in those modules is callable from the UI with
//! `invoke("<name>", {...})`. A command only works if it is listed in `generate_handler!` below.

pub mod checks;
pub mod files;
pub mod git;
pub mod model_client;
pub mod model_server;
pub mod model_settings;
pub mod model_stream;
pub mod project_setup;
pub mod sessions;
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
        // Shared state: a stop flag for each model answer that is streaming now.
        .manage(model_stream::StreamCancels::default())
        // Shared state: the session database (chats, tabs, work time), opened on first use.
        .manage(sessions::SessionStore::default())
        .invoke_handler(tauri::generate_handler![
            files::list_dir,
            files::read_file,
            files::write_file,
            files::manage::create_dir,
            files::manage::rename_path,
            files::manage::trash_path,
            files::manage::reveal_in_finder,
            git::git_status,
            git::git_branch,
            git::ensure::git_ensure_repo,
            git::changes::git_changes,
            git::commit::git_commit,
            git::head::git_head_text,
            git::head::git_ahead,
            checks::checks_environment,
            checks::checks_run_tests,
            checks::checks_problems,
            model_client::model_list,
            model_client::model_chat,
            model_client::model_complete_code,
            model_stream::model_chat_stream,
            model_stream::model_cancel,
            model_server::model_server_info,
            model_server::model_load,
            model_server::model_unload,
            model_settings::model_settings_load,
            model_settings::model_settings_save,
            project_setup::detect_pythons,
            project_setup::detect_conda_envs,
            project_setup::create_project,
            project_setup::project_config,
            sessions::session_state_get,
            sessions::session_state_set,
            sessions::session_touch,
            sessions::session_stats,
            terminal::terminal_open,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_close,
            terminal::terminal_shell_name,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start Huginn");
}
