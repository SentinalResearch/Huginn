//! `project_setup` module, Rust half: creates a new project folder, ready to code in.
//!
//! Used by the `create_project` and `project_config` commands in `project_setup.rs`.
//! A new project gets, in this order: its folder, its Python environment (the step most
//! likely to fail, so it goes first), `git init` (through the `git2` crate), a `.gitignore`,
//! and `.learneditor.json`, which records the interpreter so running code and tests can find it.

use super::detect::{expand_tilde, find_conda, find_conda_envs, home_folder, python_version};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;

/// The project config file's name, inside the project folder.
pub const CONFIG_FILE: &str = ".learneditor.json";

/// Bumped when the config file's shape changes, so old files can be upgraded.
const CONFIG_VERSION: u32 = 1;

/// Environment folders we create inside a project (and ignore in git).
const VENV_FOLDER: &str = ".venv";
const CONDA_FOLDER: &str = ".conda";


/// How many lines of a failed tool's message we show. Enough to see the reason, not a wall.
const ERROR_TAIL_LINES: usize = 4;

/// The environment the person picked, as the UI sends it (the `kind` field says which).
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum EnvChoice {
    /// A new `.venv` inside the project, made with this Python (absolute path).
    Venv { python: String },
    /// A Conda environment: `envName: "new"` makes a new one (with `python`, a version like
    /// "3.12", if given): a named env `newName` in Conda's own envs folder, so `conda activate
    /// <newName>` works anywhere, or `<project>/.conda` when no name is given. Any other
    /// `envName` uses that existing environment at `envPath`.
    Conda {
        #[serde(rename = "envName")]
        env_name: String,
        #[serde(rename = "envPath", default)]
        env_path: Option<String>,
        #[serde(default)]
        python: Option<String>,
        #[serde(rename = "newName", default)]
        new_name: Option<String>,
    },
    /// An interpreter already on this Mac (absolute path). No environment folder is made.
    Existing { interpreter: String },
}

/// What `.learneditor.json` holds. Other features read `python` to run code and tests.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectConfig {
    pub version: u32,
    /// Absolute path of the interpreter to use, e.g. `<project>/.venv/bin/python`.
    pub python: String,
    /// Its version, e.g. "3.12.4", when it could be read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub python_version: Option<String>,
    pub env: EnvRecord,
}

/// How the environment was set up, recorded for people and for future features.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EnvRecord {
    /// "venv", "conda" or "existing".
    pub kind: String,
    /// The environment folder (venv or Conda prefix). None for an existing interpreter.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    /// The Conda environment's name, when it has one (a named new env, or an existing one).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// The Python a venv was made from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_python: Option<String>,
}

/// Creates `<parent>/<name>` with the environment, git, `.gitignore` and `.learneditor.json`.
/// Returns the absolute project path. On any error, removes what it made and returns a sentence.
pub fn create_project(parent: &str, name: &str, env: &EnvChoice) -> Result<String, String> {
    let name = check_name(name)?;
    let root = expand_tilde(parent.trim(), &home_folder()).join(name);
    let existed = check_folder_is_free(&root)?;
    std::fs::create_dir_all(&root).map_err(|e| format!("Could not create {}: {e}", root.display()))?;
    match fill_project(&root, env) {
        Ok(()) => Ok(root.to_string_lossy().into_owned()),
        Err(message) => {
            undo(&root, existed);
            Err(message)
        }
    }
}

/// The steps after the folder exists. Separate so `create_project` can undo them on failure.
fn fill_project(root: &Path, env: &EnvChoice) -> Result<(), String> {
    let (python, record) = make_environment(root, env)?;
    // The git module's shared starter: branch main and the usual .gitignore lines.
    crate::git::ensure::init_repo(root)?;
    let config = ProjectConfig {
        version: CONFIG_VERSION,
        python_version: python_version(&python),
        python: python.to_string_lossy().into_owned(),
        env: record,
    };
    let json = serde_json::to_string_pretty(&config).map_err(|e| format!("Could not write {CONFIG_FILE}: {e}"))?;
    write_file(&root.join(CONFIG_FILE), &(json + "\n"))
}

/// A project name must be one plain folder name. Returns it trimmed, or why it cannot be used.
pub fn check_name(name: &str) -> Result<&str, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Give the project a name.".to_string());
    }
    if name == "." || name == ".." || name.contains('/') || name.contains('\0') {
        return Err(format!("\"{name}\" cannot be a folder name. Use letters, digits, - or _."));
    }
    Ok(name)
}

/// Refuses a folder that already has things in it, so we never mix into someone's files.
/// Returns true when the folder already existed (empty), so undo knows not to remove it.
fn check_folder_is_free(root: &Path) -> Result<bool, String> {
    if !root.exists() {
        return Ok(false);
    }
    if !root.is_dir() {
        return Err(format!("{} already exists and is a file. Pick another name.", root.display()));
    }
    let has_entries = std::fs::read_dir(root).map(|mut entries| entries.next().is_some()).unwrap_or(true);
    if has_entries {
        return Err(format!("A folder named {} already exists there and is not empty. Pick another name.", folder_name(root)));
    }
    Ok(true)
}

/// Makes the chosen environment. Returns the interpreter to record and how it was made.
fn make_environment(root: &Path, env: &EnvChoice) -> Result<(PathBuf, EnvRecord), String> {
    match env {
        EnvChoice::Venv { python } => make_venv(root, python),
        EnvChoice::Conda { env_name, python, new_name: Some(new_name), .. } if env_name == "new" => make_named_conda_env(new_name, python.as_deref()),
        EnvChoice::Conda { env_name, python, .. } if env_name == "new" => make_conda_env(root, python.as_deref()),
        EnvChoice::Conda { env_name, env_path, .. } => use_conda_env(env_name, env_path.as_deref()),
        EnvChoice::Existing { interpreter } => use_interpreter(interpreter),
    }
}

/// `<python> -m venv .venv` inside the project. Uses only Python's own venv, no network.
fn make_venv(root: &Path, python: &str) -> Result<(PathBuf, EnvRecord), String> {
    run_tool(Command::new(python).args(["-m", "venv", VENV_FOLDER]).current_dir(root), "the virtual environment")?;
    let folder = root.join(VENV_FOLDER);
    let record = EnvRecord { kind: "venv".into(), path: Some(path_text(&folder)), name: None, base_python: Some(python.to_string()) };
    // Keep the venv's own `bin/python` (a link): resolving it would skip the venv's packages.
    Ok((folder.join("bin/python"), record))
}

/// `conda create -y -p <project>/.conda python[=<version>]`, a Conda env owned by the project.
fn make_conda_env(root: &Path, version: Option<&str>) -> Result<(PathBuf, EnvRecord), String> {
    let conda = find_conda().ok_or("Conda was not found on this Mac.")?;
    let folder = root.join(CONDA_FOLDER);
    run_tool(Command::new(conda).args(["create", "-y", "-p"]).arg(&folder).arg(python_spec(version)), "the Conda environment")?;
    let record = EnvRecord { kind: "conda".into(), path: Some(path_text(&folder)), name: None, base_python: None };
    Ok((folder.join("bin/python"), record))
}

/// `conda create -y -n <name> python[=<version>]`: a named env in Conda's own envs folder.
/// Refuses a bad name, or one an env already has (we never change someone's existing env).
/// If a later step fails, this env stays: it lives outside the project folder, and removing
/// an environment on its own is riskier than leaving it (`conda env remove -n <name>` does it).
fn make_named_conda_env(name: &str, version: Option<&str>) -> Result<(PathBuf, EnvRecord), String> {
    let name = check_conda_name(name)?;
    let conda = find_conda().ok_or("Conda was not found on this Mac.")?;
    if find_conda_envs().envs.iter().any(|env| env.name == name) {
        return Err(format!("A Conda environment named {name} already exists. Pick it from the menu, or use another name."));
    }
    run_tool(Command::new(conda).args(["create", "-y", "-n", name]).arg(python_spec(version)), "the Conda environment")?;
    // Conda decides where named envs live; ask it rather than guessing the folder.
    use_conda_env(name, None)
}

/// "python" or "python=3.12": the package spec for `conda create`.
fn python_spec(version: Option<&str>) -> String {
    match version {
        Some(version) if !version.is_empty() => format!("python={version}"),
        _ => "python".to_string(),
    }
}

/// A Conda env name may use letters, digits, `-`, `_` and `.` (Conda refuses spaces, `/`, `#`
/// and `:`). Returns it trimmed, or why it cannot be used.
pub fn check_conda_name(name: &str) -> Result<&str, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Give the Conda environment a name.".to_string());
    }
    let allowed = |character: char| character.is_ascii_alphanumeric() || "-_.".contains(character);
    if !name.chars().all(allowed) || name.starts_with('.') {
        return Err(format!("\"{name}\" cannot be a Conda environment name. Use letters, digits, - or _."));
    }
    Ok(name)
}

/// Uses an existing Conda environment. Its path comes from the UI, or is looked up by name.
fn use_conda_env(name: &str, path: Option<&str>) -> Result<(PathBuf, EnvRecord), String> {
    let path = match path {
        Some(path) => path.to_string(),
        None => find_conda_envs().envs.into_iter().find(|env| env.name == name).map(|env| env.path).ok_or(format!("No Conda environment named {name}."))?,
    };
    let python = Path::new(&path).join("bin/python");
    if !python.exists() {
        return Err(format!("The Conda environment {name} has no Python in it."));
    }
    let record = EnvRecord { kind: "conda".into(), path: Some(path), name: Some(name.to_string()), base_python: None };
    Ok((python, record))
}

/// Uses an interpreter already on this Mac, as is.
fn use_interpreter(interpreter: &str) -> Result<(PathBuf, EnvRecord), String> {
    let python = PathBuf::from(interpreter);
    if !python.is_file() {
        return Err(format!("{interpreter} was not found."));
    }
    let record = EnvRecord { kind: "existing".into(), path: None, name: None, base_python: None };
    Ok((python, record))
}

/// Runs a setup tool and turns a failure into "Could not create <what>: <its last lines>".
fn run_tool(command: &mut Command, what: &str) -> Result<(), String> {
    let output = command.output().map_err(|e| format!("Could not create {what}: {e}"))?;
    if output.status.success() {
        return Ok(());
    }
    let message = String::from_utf8_lossy(&output.stderr);
    Err(format!("Could not create {what}: {}", last_lines(&message, ERROR_TAIL_LINES)))
}

/// The last `count` non-empty lines of a tool's message: that is where the reason usually is.
pub fn last_lines(text: &str, count: usize) -> String {
    let lines: Vec<&str> = text.lines().map(str::trim).filter(|line| !line.is_empty()).collect();
    let start = lines.len().saturating_sub(count);
    let tail = lines[start..].join(" ");
    if tail.is_empty() { "it stopped without saying why.".to_string() } else { tail }
}

/// Removes what a failed `create_project` made: the whole folder if we created it, otherwise
/// (the folder was there and empty) only the entries we add.
fn undo(root: &Path, existed: bool) {
    if !existed {
        let _ = std::fs::remove_dir_all(root);
        return;
    }
    for entry in [VENV_FOLDER, CONDA_FOLDER, ".git"] {
        let _ = std::fs::remove_dir_all(root.join(entry));
    }
    for entry in [".gitignore", CONFIG_FILE] {
        let _ = std::fs::remove_file(root.join(entry));
    }
}

/// Reads `<root>/.learneditor.json`. None when the file is missing.
pub fn read_config(root: &str) -> Result<Option<ProjectConfig>, String> {
    let path = Path::new(root).join(CONFIG_FILE);
    let Ok(text) = std::fs::read_to_string(&path) else { return Ok(None) };
    serde_json::from_str(&text).map(Some).map_err(|e| format!("{CONFIG_FILE} in {root} cannot be read: {e}"))
}

/// Writes a small text file, with a readable error.
fn write_file(path: &Path, contents: &str) -> Result<(), String> {
    std::fs::write(path, contents).map_err(|e| format!("Could not write {}: {e}", path.display()))
}

/// A path as text, for the config file.
fn path_text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// The last part of a path, for messages.
fn folder_name(path: &Path) -> String {
    path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project_setup::detect::find_pythons;

    /// A fake "existing interpreter": any file works, since nothing runs it during setup.
    fn fake_interpreter(folder: &Path) -> String {
        let path = folder.join("python3");
        std::fs::write(&path, "").unwrap();
        path_text(&path)
    }

    #[test]
    fn names_are_checked() {
        assert_eq!(check_name("  habit-tracker "), Ok("habit-tracker"));
        assert!(check_name("").is_err());
        assert!(check_name("a/b").is_err());
        assert!(check_name("..").is_err());
    }

    #[test]
    fn conda_names_are_checked() {
        assert_eq!(check_conda_name(" habit-tracker "), Ok("habit-tracker"));
        assert_eq!(check_conda_name("ml_3.12"), Ok("ml_3.12"));
        assert!(check_conda_name("").is_err());
        assert!(check_conda_name("my env").is_err());
        assert!(check_conda_name("a/b").is_err());
        assert!(check_conda_name(".hidden").is_err());
    }

    #[test]
    fn env_choice_reads_the_ui_shape() {
        let conda: EnvChoice = serde_json::from_str(r#"{"kind":"conda","envName":"new","python":"3.12"}"#).unwrap();
        assert_eq!(conda, EnvChoice::Conda { env_name: "new".into(), env_path: None, python: Some("3.12".into()), new_name: None });
        let named: EnvChoice = serde_json::from_str(r#"{"kind":"conda","envName":"new","newName":"habit-tracker"}"#).unwrap();
        assert_eq!(named, EnvChoice::Conda { env_name: "new".into(), env_path: None, python: None, new_name: Some("habit-tracker".into()) });
        let venv: EnvChoice = serde_json::from_str(r#"{"kind":"venv","python":"/usr/bin/python3"}"#).unwrap();
        assert_eq!(venv, EnvChoice::Venv { python: "/usr/bin/python3".into() });
    }

    #[test]
    fn existing_interpreter_project_gets_git_and_config() {
        let temp = tempfile::tempdir().unwrap();
        let interpreter = fake_interpreter(temp.path());
        let parent = path_text(&temp.path().join("Projects"));
        let root = create_project(&parent, "demo", &EnvChoice::Existing { interpreter: interpreter.clone() }).unwrap();
        assert!(Path::new(&root).join(".git").is_dir());
        assert!(std::fs::read_to_string(Path::new(&root).join(".gitignore")).unwrap().contains(".venv/"));
        let config = read_config(&root).unwrap().unwrap();
        assert_eq!(config.python, interpreter);
        assert_eq!(config.env.kind, "existing");
    }

    #[test]
    fn a_folder_with_files_is_refused_and_left_alone() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("taken");
        std::fs::create_dir(&root).unwrap();
        std::fs::write(root.join("notes.txt"), "mine").unwrap();
        let env = EnvChoice::Existing { interpreter: fake_interpreter(temp.path()) };
        let error = create_project(&path_text(temp.path()), "taken", &env).unwrap_err();
        assert!(error.contains("not empty"), "{error}");
        assert!(root.join("notes.txt").exists());
    }

    #[test]
    fn a_failed_setup_removes_what_it_made() {
        let temp = tempfile::tempdir().unwrap();
        let env = EnvChoice::Existing { interpreter: "/no/such/python".into() };
        assert!(create_project(&path_text(temp.path()), "gone", &env).is_err());
        assert!(!temp.path().join("gone").exists());
    }

    #[test]
    fn missing_config_is_none() {
        let temp = tempfile::tempdir().unwrap();
        assert_eq!(read_config(&path_text(temp.path())), Ok(None));
    }

    #[test]
    fn last_lines_keeps_the_end() {
        assert_eq!(last_lines("a\n\nb\nc\n", 2), "b c");
        assert_eq!(last_lines("", 2), "it stopped without saying why.");
    }

    #[test]
    fn venv_project_runs_on_its_own_python() {
        // Uses a real Python when this machine has one; otherwise there is nothing to check.
        let Some(python) = find_pythons().into_iter().next() else { return };
        let temp = tempfile::tempdir().unwrap();
        let root = create_project(&path_text(temp.path()), "venv-demo", &EnvChoice::Venv { python: python.path }).unwrap();
        let config = read_config(&root).unwrap().unwrap();
        assert!(Path::new(&config.python).exists());
        assert!(config.python.ends_with(".venv/bin/python"));
        assert!(config.python_version.is_some());
    }
}
