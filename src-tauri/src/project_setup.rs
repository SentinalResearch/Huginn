//! `project_setup` module, Rust half: finds the Pythons on this Mac and creates new projects.
//!
//! The Start screen's "New project" panel calls these commands. It asks which Python
//! interpreters and Conda environments exist (so the person picks a real one), then asks to
//! create the project folder with git and a Python environment inside it.
//!
//! The work is split in two files so each reads on its own:
//! - `project_setup/detect.rs`: looking for interpreters and Conda environments.
//! - `project_setup/create.rs`: making the folder, git, the environment and the config file.
//!
//! This file only holds the Tauri commands. Full module docs (both halves):
//! src/modules/project_setup/README.md.

mod create;
mod detect;

pub use create::{EnvChoice, EnvRecord, ProjectConfig, CONFIG_FILE};
pub use detect::{CondaEnv, CondaInfo, PythonFound};
// Shared with `setup_check`, whose "Python found" row must agree with the New project panel,
// and whose `tools = detect("uv", "conda", "brew")` line reports Conda.
pub use detect::{find_conda, find_pythons, home_folder};

/// Lists the Python 3 interpreters found on this Mac, newest version first.
///
/// Looks in Homebrew (`/opt/homebrew/bin`, `/usr/local/bin`), pyenv (`~/.pyenv/versions`),
/// uv (`~/.local/share/uv/python/*/bin/python3`), Conda's base environment, every folder on PATH, and `/usr/bin/python3` (only when Apple's developer tools are
/// installed, because otherwise running it pops up an install dialog).
/// Never fails because one interpreter is broken: that one is simply left out.
/// Side effects: runs `<python> --version` for each candidate.
#[tauri::command]
pub async fn detect_pythons() -> Result<Vec<PythonFound>, String> {
    run_blocking(detect::find_pythons).await
}

/// Lists the Conda environments, using `conda env list --json`.
///
/// Returns `conda: null` and no environments when Conda is not installed; that is normal.
/// Side effects: runs `conda env list --json`, and `<env>/bin/python --version` per environment.
#[tauri::command]
pub async fn detect_conda_envs() -> Result<CondaInfo, String> {
    run_blocking(detect::find_conda_envs).await
}

/// Creates a new project folder `<parent>/<name>` with git and the chosen Python environment.
///
/// `parent` may start with `~/`. `env` is `{kind:"venv", python}`,
/// `{kind:"conda", envName:"new"|<name>, envPath?, python?}` or `{kind:"existing", interpreter}`.
/// Returns the absolute project path.
/// Errors (readable sentences): bad name, the folder exists and is not empty, the environment
/// could not be made (with the tool's own message), or a file could not be written. On error
/// everything this call made is removed again, so the person can simply try again.
/// Side effects: creates folders and files, runs `python -m venv` or `conda create` (Conda
/// downloads packages from the person's own configured channels).
#[tauri::command]
pub async fn create_project(parent: String, name: String, env: EnvChoice) -> Result<String, String> {
    run_blocking(move || create::create_project(&parent, &name, &env)).await?
}

/// Reads a project's `.learneditor.json`, or returns null when the project has none (for
/// example a folder the app did not create). Other features use it to find the interpreter
/// for running code and tests. Errors: the file exists but is not valid JSON.
#[tauri::command]
pub async fn project_config(root: String) -> Result<Option<ProjectConfig>, String> {
    run_blocking(move || create::read_config(&root)).await?
}

/// Runs slow, blocking work (starting processes) off the UI thread, so the window never freezes.
async fn run_blocking<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| format!("Project setup stopped unexpectedly: {error}"))
}
