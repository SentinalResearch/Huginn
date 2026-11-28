//! `sessions` module: lets the UI finish saving before the app quits.
//!
//! Why: the UI saves chats and open tabs a moment after each change (so a streaming answer is
//! one write, not hundreds). Quitting inside that moment lost the last change. So when the app
//! is asked to quit (⌘Q, the menu, or closing the window), this holds the quit, tells the UI
//! with the `app-will-quit` event, and quits as soon as the UI calls `app_ready_to_quit`, or
//! after SAVE_WAIT at the latest, so a stuck UI can never keep the app open.
//!
//! Wired in lib.rs (the window's close button and the run loop's exit request).
//! UI side: src/modules/sessions/useSaveBeforeQuit.ts.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// Name of the event that tells the UI to save now. The UI listens for this exact name.
pub const WILL_QUIT_EVENT: &str = "app-will-quit";

/// The longest the app waits for the UI to save before quitting anyway. A save is one small
/// database write, so this is plenty, and still feels like an instant quit.
const SAVE_WAIT: Duration = Duration::from_millis(1500);

/// Whether a quit is already under way, so the second request (our own exit) goes through.
#[derive(Default)]
pub struct QuitState {
    asked: AtomicBool,
}

/// Starts a quit with exit code `code`: tells the UI to save and quits when it is done (or after
/// SAVE_WAIT). Returns true when this call is handling the quit, so the caller must hold the
/// close or exit it was asked for; false when a quit is already under way, so it should go on.
///
/// Side effects: emits `app-will-quit`, starts a timer thread that quits the app.
pub fn begin(app: &AppHandle, code: i32) -> bool {
    let state = app.state::<QuitState>();
    if state.asked.swap(true, Ordering::SeqCst) {
        return false;
    }
    if app.emit(WILL_QUIT_EVENT, ()).is_err() {
        // No UI to tell: quit right away.
        app.exit(code);
        return true;
    }
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(SAVE_WAIT);
        handle.exit(code);
    });
    true
}

/// The UI has saved everything: quits now.
///
/// Side effect: ends the app.
#[tauri::command]
pub fn app_ready_to_quit(app: AppHandle) {
    app.exit(0);
}
