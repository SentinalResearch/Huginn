//! `checks` module, Rust half: finds the programs the checks run, the project's Python and Ruff.
//!
//! Where Python comes from, in order:
//! 1. `<root>/.learneditor.json` with `{ "python": "/abs/path" }`, written by project setup;
//! 2. the project's own `<root>/.venv/bin/python`;
//! 3. `python3` on the search path.
//!
//! Where Ruff comes from, in order: the project's `.venv`, next to the project's Python, the
//! search path, and last the copy bundled inside Huginn.app (a Tauri sidecar, see
//! docs/RELEASING.md), so Problems and formatting work before anything is installed.
//!
//! The app is started from Finder, which gives it a very short PATH (no Homebrew), so the
//! search also looks in the usual install folders, and in Huginn's own tools environment
//! (`huginn_tools_dir`), where the Setup check installs basedpyright when there is neither uv
//! nor a project environment. Used by `checks.rs`, and through it by
//! `code_map.rs` (the map reads the code with the same Python).

use std::path::{Path, PathBuf};

/// The settings file project setup writes into the project folder.
pub const PROJECT_CONFIG_FILE: &str = ".learneditor.json";

/// Folders searched after PATH, because apps opened from Finder do not get the shell's PATH.
const EXTRA_SEARCH_DIRS: [&str; 4] = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];

/// Huginn's own tools environment, under the home folder: a plain `python -m venv` made by the
/// Setup check, holding basedpyright when nothing better is there (see setup_check/install.rs).
const HUGINN_TOOLS_FOLDER: &str = "Library/Application Support/Huginn/tools";

/// Where Huginn's own tools environment lives (`~/Library/Application Support/Huginn/tools`),
/// whether or not it exists yet. `None` only when $HOME is not set.
pub fn huginn_tools_dir() -> Option<PathBuf> {
    std::env::var_os("HOME").map(|home| Path::new(&home).join(HUGINN_TOOLS_FOLDER))
}

/// The Python the checks run with, and a short name for it.
#[derive(Debug, Clone, PartialEq)]
pub struct Python {
    pub path: PathBuf,
    /// Shown in the Terminal panel's "zsh · .venv": the environment folder name, or "python3".
    pub label: String,
}

/// Picks the Python for the project at `root` (see the order at the top of this file).
/// Never fails: when nothing is found it returns plain "python3", and running it reports why.
pub fn find_python(root: &Path) -> Python {
    if let Some(path) = configured_python(root) {
        return Python { label: label_for(&path), path };
    }
    let venv_python = root.join(".venv/bin/python");
    if venv_python.exists() {
        return Python { path: venv_python, label: ".venv".to_string() };
    }
    let path = find_on_search_path("python3").unwrap_or_else(|| PathBuf::from("python3"));
    Python { path, label: "python3".to_string() }
}

/// Finds Ruff: the project's `.venv` first (the version the project pinned), then the folder of
/// the chosen Python, then the search path, then the Ruff bundled with Huginn. `None` only when
/// none of these exists (in practice: a development build without the sidecar fetched).
pub fn find_ruff(root: &Path, python: &Python) -> Option<PathBuf> {
    find_project_tool(root, python, "ruff").or_else(|| bundled_program("ruff"))
}

/// A program bundled inside the app (`bundle.externalBin` in tauri.conf.json). Tauri places
/// sidecars next to the app's own executable (`Huginn.app/Contents/MacOS/ruff`, and
/// `target/debug/ruff` under `npm run tauri dev`), without the target-triple suffix the
/// source file has. `None` when it is not there.
pub fn bundled_program(program: &str) -> Option<PathBuf> {
    let executable = std::env::current_exe().ok()?;
    let path = executable.parent()?.join(program);
    path.is_file().then_some(path)
}

/// Finds a Python tool's program by name (`ruff`, `basedpyright-langserver`), in the same order
/// as `find_ruff`: the project's `.venv/bin`, the chosen Python's folder, then the search path
/// (with ~/.local/bin, where `uv tool install` puts programs, and Huginn's tools environment).
/// `None` when it is not installed.
/// Also used by the `language_server` module to find basedpyright.
pub fn find_project_tool(root: &Path, python: &Python, program: &str) -> Option<PathBuf> {
    let next_to_python = python.path.parent().map(|bin| bin.join(program));
    let candidates = [Some(root.join(".venv/bin").join(program)), next_to_python];
    candidates.into_iter().flatten().find(|path| path.is_file()).or_else(|| find_on_search_path(program))
}

/// Reads the `python` entry of `.learneditor.json`. A relative path counts from the project.
fn configured_python(root: &Path) -> Option<PathBuf> {
    let text = std::fs::read_to_string(root.join(PROJECT_CONFIG_FILE)).ok()?;
    let config: serde_json::Value = serde_json::from_str(&text).ok()?;
    let python = config["python"].as_str()?.trim();
    if python.is_empty() {
        return None;
    }
    Some(root.join(python))
}

/// A short name for an interpreter: its environment folder (".venv", "venv") when it lives in
/// one, otherwise the program name ("python3.12").
fn label_for(python: &Path) -> String {
    // A virtual environment is a folder holding `pyvenv.cfg`, with Python in its `bin` folder.
    let environment = python.parent().and_then(Path::parent);
    if let Some(folder) = environment.filter(|folder| folder.join("pyvenv.cfg").exists()) {
        if let Some(name) = folder.file_name() {
            return name.to_string_lossy().into_owned();
        }
    }
    python.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_else(|| "python".to_string())
}

/// Looks for `program` in each PATH folder, then in `EXTRA_SEARCH_DIRS`, ~/.local/bin (where
/// `uv tool` and `pipx` put programs like Ruff) and last Huginn's own tools environment.
pub fn find_on_search_path(program: &str) -> Option<PathBuf> {
    let mut folders: Vec<PathBuf> = std::env::var_os("PATH").map(|path| std::env::split_paths(&path).collect()).unwrap_or_default();
    folders.extend(EXTRA_SEARCH_DIRS.iter().map(PathBuf::from));
    if let Some(home) = std::env::var_os("HOME") {
        folders.push(Path::new(&home).join(".local/bin"));
    }
    folders.extend(huginn_tools_dir().map(|tools| tools.join("bin")));
    folders.into_iter().map(|folder| folder.join(program)).find(|path| path.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn the_project_config_wins() {
        let dir = tempfile::tempdir().unwrap();
        let env = dir.path().join("envs/learn");
        fs::create_dir_all(env.join("bin")).unwrap();
        fs::write(env.join("pyvenv.cfg"), "home = /usr/bin\n").unwrap();
        let config = format!("{{ \"python\": \"{}\" }}", env.join("bin/python").display());
        fs::write(dir.path().join(PROJECT_CONFIG_FILE), config).unwrap();

        let python = find_python(dir.path());
        assert_eq!(python.path, env.join("bin/python"));
        assert_eq!(python.label, "learn");
    }

    #[test]
    fn huginns_tools_environment_is_in_application_support() {
        let tools = huginn_tools_dir().unwrap();
        assert!(tools.ends_with("Library/Application Support/Huginn/tools"), "{tools:?}");
    }

    #[test]
    fn a_venv_comes_next() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join(".venv/bin")).unwrap();
        fs::write(dir.path().join(".venv/bin/python"), "").unwrap();
        assert_eq!(find_python(dir.path()), Python { path: dir.path().join(".venv/bin/python"), label: ".venv".into() });
    }

    #[test]
    fn otherwise_system_python3() {
        let dir = tempfile::tempdir().unwrap();
        let python = find_python(dir.path());
        assert_eq!(python.label, "python3");
        assert!(python.path.ends_with("python3"));
    }

    #[test]
    fn a_missing_bundled_program_is_none() {
        assert_eq!(bundled_program("no-such-sidecar-program"), None);
    }

    #[test]
    fn a_program_outside_an_environment_is_named_by_its_file() {
        assert_eq!(label_for(Path::new("/usr/bin/python3")), "python3");
    }
}
