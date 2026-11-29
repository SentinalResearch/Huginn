//! `setup_check` module, Rust half: the Setup check screen's commands.
//!
//! The Setup check (src/modules/setup_check) shows one row per thing a learner needs: Python,
//! the project's environment, pytest, Ruff, basedpyright, and the model rows (checked in the
//! UI). This half looks at the tools (`status.rs`) and runs a row's Fix when the person clicks
//! it (`install.rs`). Looking changes nothing; a Fix runs only the one fixed command it showed.
//!
//! Full module docs (both halves): src/modules/setup_check/README.md.

mod install;
mod status;

pub use install::{FixAction, InstallResult};
pub use status::{Fix, Item, SetupTools};

use crate::project_setup::find_pythons;
use std::path::{Path, PathBuf};

/// Checks the tools for the project at `root` (null when no project is open).
///
/// Side effects: runs each Python's `--version` and `<python> -c "import pytest"`. Never fails;
/// runs on a background thread (`async`) so the window stays responsive.
#[tauri::command(async)]
pub fn setup_check_status(root: Option<String>) -> SetupTools {
    status::check(root.as_deref().map(Path::new), &machine())
}

/// Runs the Fix `action` for the project at `root`: makes its `.venv`, or installs pytest, Ruff
/// or basedpyright into it (see install.rs for the exact commands).
///
/// Side effects: creates the environment or installs packages (pip and uv download from PyPI),
/// for at most 10 minutes. Errors: there is nothing to install into (no environment, no
/// Python); a failing install is not an error but `ok: false` with the tool's last words.
#[tauri::command(async)]
pub fn setup_install(root: String, action: FixAction) -> Result<InstallResult, String> {
    let machine = machine();
    let plan = install::plan_for(action, Path::new(&root), &machine.pythons, machine.uv.as_deref())?;
    Ok(install::run_plan(&plan))
}

/// What this Mac has: its Pythons (newest first) and uv.
fn machine() -> status::Machine {
    let pythons = find_pythons().into_iter().map(|python| PathBuf::from(python.path)).collect();
    status::Machine { pythons, uv: find_uv() }
}

/// The `uv` program: where its installer puts it (~/.local/bin), then Homebrew's folders.
fn find_uv() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from)?;
    [home.join(".local/bin/uv"), home.join(".cargo/bin/uv"), PathBuf::from("/opt/homebrew/bin/uv"), PathBuf::from("/usr/local/bin/uv")]
        .into_iter()
        .find(|path| path.is_file())
}
