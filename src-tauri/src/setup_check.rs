//! `setup_check` module, Rust half: the Setup check screen's commands.
//!
//! The Setup check (src/modules/setup_check) shows one row per thing a learner needs: Python,
//! the helper tools (uv, Conda, Homebrew), the project's environment, pytest, Ruff,
//! basedpyright, and the model rows (checked in the UI). This half looks at this Mac
//! (`machine.rs`) and the tools (`status.rs`), and runs a row's Fix when the person asks for it
//! (`install.rs`). Looking changes nothing; a Fix runs only the fixed commands it showed.
//!
//! Full module docs (both halves): src/modules/setup_check/README.md.

mod install;
mod machine;
mod status;

pub use install::{FixAction, InstallResult};
pub use status::{Fix, FoundPython, Item, Managers, SetupTools};

use machine::Machine;
use serde::Serialize;
use std::path::Path;
use std::sync::Arc;
use tauri::Emitter;

/// The event that carries an install's output to the UI while it runs.
const INSTALL_EVENT: &str = "setup-install";

/// One install event (matches `InstallEvent` in src/modules/setup_check/api.ts).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
enum InstallEvent {
    /// One line the tool printed.
    #[serde(rename_all = "camelCase")]
    Line { request_id: String, text: String },
    /// The last event of an install, after every line.
    #[serde(rename_all = "camelCase")]
    Done { request_id: String, ok: bool, output: String },
}

/// Checks the tools for the project at `root` (null when no project is open).
///
/// Side effects: runs each Python's `--version` and `<python> -c "import pytest"`. Never fails;
/// runs on a background thread (`async`) so the window stays responsive.
#[tauri::command(async)]
pub fn setup_check_status(root: Option<String>) -> SetupTools {
    status::check(root.as_deref().map(Path::new), &Machine::find())
}

/// Runs the Fix `action` for the project at `root` (null when none is open): makes its `.venv`,
/// installs pytest, Ruff or basedpyright into it, installs basedpyright with uv or into Huginn's
/// tools environment, or opens Apple's Command Line Tools installer (see install.rs for the
/// exact commands).
///
/// With a `request_id`, each line the tools print is sent as an `INSTALL_EVENT` while they run,
/// then one last event with ok and output.
/// Side effects: creates environments or installs packages (pip and uv download from PyPI),
/// at most 10 minutes per command. Errors: there is nothing to install into (no environment,
/// no Python); a failing install is not an error but `ok: false` with the tools' last words.
#[tauri::command(async)]
pub fn setup_install(app: tauri::AppHandle, root: Option<String>, action: FixAction, request_id: Option<String>) -> Result<InstallResult, String> {
    let plan = install::plan_for(action, root.as_deref().map(Path::new), &Machine::find())?;
    let Some(request_id) = request_id else { return Ok(install::run_plan(&plan, Arc::new(|_: &str| {}))) };
    // A failed emit only means the window closed; the install itself goes on.
    let (window, id) = (app.clone(), request_id.clone());
    let result = install::run_plan(&plan, Arc::new(move |line: &str| {
        let _ = window.emit(INSTALL_EVENT, InstallEvent::Line { request_id: id.clone(), text: line.to_string() });
    }));
    let _ = app.emit(INSTALL_EVENT, InstallEvent::Done { request_id, ok: result.ok, output: result.output.clone() });
    Ok(result)
}

/// The download pages a Setup check row may open. Fixed here, so the UI can only open these.
const DOWNLOAD_PAGES: [(&str, &str); 2] = [("ollama", "https://ollama.com/download"), ("python", "https://www.python.org/downloads/macos/")];

/// Opens a download page (`page`: "ollama" or "python") in the person's web browser, for a
/// row whose fix is an app the person installs themselves.
///
/// Side effects: runs macOS's `open` with that fixed address. Errors: an unknown page name, or
/// `open` failing.
#[tauri::command]
pub fn setup_open_page(page: String) -> Result<(), String> {
    let (_, url) = DOWNLOAD_PAGES.iter().find(|(name, _)| *name == page).ok_or(format!("No download page named {page}."))?;
    let status = std::process::Command::new("/usr/bin/open").arg(url).status().map_err(|e| format!("Could not open {url}: {e}"))?;
    if status.success() { Ok(()) } else { Err(format!("Could not open {url}.")) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn install_events_have_the_shape_the_ui_reads() {
        let line = InstallEvent::Line { request_id: "1".into(), text: "hi".into() };
        assert_eq!(serde_json::to_value(line).unwrap(), serde_json::json!({ "kind": "line", "requestId": "1", "text": "hi" }));
        let done = InstallEvent::Done { request_id: "1".into(), ok: true, output: "hi".into() };
        assert_eq!(serde_json::to_value(done).unwrap(), serde_json::json!({ "kind": "done", "requestId": "1", "ok": true, "output": "hi" }));
    }
}
