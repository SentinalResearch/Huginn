//! Rust core of the learning-first editor: wires our modules into the Tauri app.
//!
//! What lives here: only the wiring. Each feature is its own module with its own README:
//! - `files`    - list folders, read and save files (README: src/modules/files/README.md)
//! - `git`      - git status, changes and commits (README: src/modules/git/README.md)
//! - `checks`   - runs pytest and Ruff             (README: src/modules/checks/README.md)
//! - `code_map` - how the Python code connects, for the Map page (README: src/modules/code_map/README.md)
//! - `language_server` - basedpyright for Python smarts (README: src/modules/language_server/README.md)
//! - `terminal` - real shell sessions             (README: src/modules/terminal/README.md)
//! - `project_setup` - new projects and environments (README: src/modules/project_setup/README.md)
//! - `setup_check` - the Setup check screen: what is installed, and its Fix buttons
//!                                                (README: src/modules/setup_check/README.md)
//! - `sessions` - saved chats, tabs and work time  (README: src/modules/sessions/README.md)
//! - `model_client`, `model_stream`, `model_server`, `model_pull`, `model_settings` - local
//!   models: calls, streamed answers, loading and unloading, downloads (Ollama), saved settings
//!                                                (README: src/modules/model_settings/README.md)
//! - `app_menu` - the Mac menu bar, with Settings… (⌘,)
//! - `window_buttons` - macOS only: keeps the window buttons centred in the header
//!
//! Every function marked `#[tauri::command]` in those modules is callable from the UI with
//! `invoke("<name>", {...})`. A command only works if it is listed in `generate_handler!` below.

pub mod app_menu;
pub mod checks;
pub mod cloud;
mod cloud_key;
pub mod code_map;
pub mod debugger;
pub mod files;
pub mod git;
pub mod language_server;
mod message_framing;
pub mod model_client;
pub mod model_context;
pub mod model_pull;
pub mod model_server;
pub mod model_settings;
pub mod model_stream;
pub mod project_setup;
pub mod sessions;
pub mod setup_check;
mod shell_integration;
pub mod terminal;
#[cfg(target_os = "macos")]
pub mod window_buttons;

/// Builds and starts the desktop app. Blocks until the last window closes.
///
/// Panics if Tauri cannot start (for example a broken `tauri.conf.json`), because the app
/// cannot do anything useful without its window.
pub fn run() {
    tauri::Builder::default()
        // Native "Open Folder" dialog, used by the UI's Open Folder button.
        .plugin(tauri_plugin_dialog::init())
        // Window buttons centred in the header (also in full screen), and the Mac menu bar.
        .setup(|app| {
            place_window_buttons(app);
            app_menu::install(app)?;
            Ok(())
        })
        // Shared state: the open terminal sessions, looked up by id in each terminal command.
        .manage(terminal::TerminalSessions::default())
        // Shared state: the watch on the open project folder (files/watch.rs).
        .manage(files::watch::FolderWatch::default())
        // Shared state: the running Python language server (language_server.rs).
        .manage(language_server::LanguageServers::default())
        .manage(debugger::Debuggers::default())
        // Shared state: a stop flag for each model answer that is streaming now.
        .manage(model_stream::StreamCancels::default())
        // Shared state: the session database (chats, tabs, work time), opened on first use.
        .manage(sessions::SessionStore::default())
        // Shared state: whether a quit is under way (sessions/quit.rs).
        .manage(sessions::quit::QuitState::default())
        // Closing the window quits the app; first let the UI save (sessions/quit.rs).
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if sessions::quit::begin(tauri::Manager::app_handle(window), 0) {
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            files::list_dir,
            files::read_file,
            files::write_file,
            files::manage::create_dir,
            files::manage::rename_path,
            files::manage::trash_path,
            files::manage::reveal_in_finder,
            files::watch::watch_folder,
            files::watch::unwatch_folder,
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
            checks::format::checks_format,
            code_map::code_map_build,
            debugger::debugger_prepare,
            debugger::debugger_explain,
            debugger::debugger_connect,
            debugger::debugger_send,
            debugger::debugger_close,
            language_server::language_server_start,
            language_server::language_server_send,
            language_server::language_server_stop,
            cloud::cloud_key_save,
            cloud::cloud_key_delete,
            model_client::model_list,
            model_client::model_chat,
            model_client::model_complete_code,
            model_stream::model_chat_stream,
            model_stream::model_cancel,
            model_server::model_server_info,
            model_server::model_load,
            model_server::model_unload,
            model_pull::model_pull,
            model_context::model_fit_context,
            model_settings::model_settings_load,
            model_settings::model_settings_save,
            project_setup::detect_pythons,
            project_setup::detect_conda_envs,
            project_setup::create_project,
            project_setup::project_config,
            setup_check::setup_check_status,
            setup_check::setup_install,
            setup_check::setup_open_page,
            sessions::session_state_get,
            sessions::session_state_set,
            sessions::session_touch,
            sessions::session_stats,
            sessions::quit::app_ready_to_quit,
            terminal::terminal_open,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_close,
            terminal::terminal_shell_name,
        ])
        .build(tauri::generate_context!())
        .expect("failed to start Huginn")
        // ⌘Q and Huginn ▸ Quit: first let the UI save (sessions/quit.rs).
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, code, .. } = event {
                if sessions::quit::begin(app, code.unwrap_or(0)) {
                    api.prevent_exit();
                }
            }
        });
}

/// Hands the main window to `window_buttons` (macOS). Runs in `setup`, on the main thread.
/// If the window or its native handle is missing, the buttons just stay in macOS's default place.
#[cfg(target_os = "macos")]
fn place_window_buttons(app: &tauri::App) {
    use tauri::Manager;
    let Some(window) = app.get_webview_window("main") else { return };
    let Ok(pointer) = window.ns_window() else { return };
    // SAFETY: Tauri returns a live NSWindow pointer, and setup runs on the main thread.
    let ns_window = unsafe { &*(pointer as *const objc2_app_kit::NSWindow) };
    // Tell the UI how far to slide the header when macOS's full-screen title bar slides in
    // (src/shell/useFullscreen.ts listens). A failed emit only means the header doesn't slide.
    // macOS also moves the buttons on resizes, focus changes and leaving full screen without a
    // notice we can observe, so place them again after those window events.
    let events_handle = app.handle().clone();
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Focused(_) | tauri::WindowEvent::ScaleFactorChanged { .. }) {
            let _ = events_handle.run_on_main_thread(window_buttons::place_again);
        }
    });
    let handle = app.handle().clone();
    window_buttons::keep_in_header(ns_window, move |slide| {
        use tauri::Emitter;
        let _ = handle.emit("titlebar-reveal", slide);
    });
}

/// Other platforms draw their own window buttons; nothing to do.
#[cfg(not(target_os = "macos"))]
fn place_window_buttons(_app: &tauri::App) {}
