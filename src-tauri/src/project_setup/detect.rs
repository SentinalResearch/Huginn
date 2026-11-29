//! `project_setup` module, Rust half: finds Python interpreters and Conda environments.
//!
//! Used by the `detect_pythons` and `detect_conda_envs` commands in `project_setup.rs`, which
//! feed the Python / Conda env / Interpreter menu on the Start screen.
//!
//! Why we search fixed folders as well as PATH: an app opened from the Dock gets a short PATH
//! (`/usr/bin:/bin:/usr/sbin:/sbin`), not the person's shell PATH, so Homebrew, pyenv, uv and
//! Conda Pythons would be missed if we only looked at PATH.
//!
//! Also used by the `setup_check` module (its "Python found" row and the `tools = detect(...)`
//! line), through `find_pythons` and `find_conda` re-exported in project_setup.rs.

use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Command;

/// One Python 3 interpreter found on this Mac, as the UI receives it.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PythonFound {
    /// Absolute path to run, for example `/opt/homebrew/bin/python3.13`.
    pub path: String,
    /// Full version, for example `3.13.1`.
    pub version: String,
    /// What the menu shows when a version alone is not enough: `~/.pyenv/versions/3.12.4/bin/python (3.12.4)`.
    pub label: String,
}

/// One Conda environment.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CondaEnv {
    /// `base` for the root environment, otherwise the environment's folder name.
    pub name: String,
    /// Absolute path of the environment (its "prefix").
    pub path: String,
    /// Python version inside it, or None when it has no Python.
    pub version: Option<String>,
}

/// What we know about Conda on this Mac.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CondaInfo {
    /// Absolute path of the `conda` program, or None when Conda is not installed.
    pub conda: Option<String>,
    /// Its environments. Empty when Conda is not installed.
    pub envs: Vec<CondaEnv>,
}

/// Apple's stub that offers to install the developer tools when they are missing.
const APPLE_STUB_PYTHON: &str = "/usr/bin/python3";

/// Folders that hold Homebrew's (and python.org installer's) `python3*` programs.
const FIXED_PYTHON_FOLDERS: [&str; 2] = ["/opt/homebrew/bin", "/usr/local/bin"];

/// Where `uv python install` keeps its Pythons, relative to the home folder: one folder per
/// version (`cpython-3.12.7-macos-aarch64-none`), each with `bin/python3`.
const UV_PYTHONS_FOLDER: &str = ".local/share/uv/python";

/// Where Conda is usually installed, relative to the home folder (`~`) or absolute. Each place
/// is the `conda` program, which sits in `<base>/bin` next to the base environment's `python3`.
const CONDA_PLACES: [&str; 7] = [
    "~/miniconda3/bin/conda",
    "~/anaconda3/bin/conda",
    "~/miniforge3/bin/conda",
    "/opt/homebrew/Caskroom/miniconda/base/bin/conda",
    "/opt/homebrew/Caskroom/miniforge/base/bin/conda",
    "/opt/miniconda3/bin/conda",
    "/opt/anaconda3/bin/conda",
];

/// Finds every working Python 3, removes duplicates (the same program under two names), and
/// sorts newest version first. Interpreters that fail to report a version are left out.
pub fn find_pythons() -> Vec<PythonFound> {
    let home = home_folder();
    let mut seen = HashSet::new();
    let mut found = Vec::new();
    for candidate in python_candidates(&home) {
        // Two names often point at one program (python3 -> python3.13); keep the first name.
        let real = std::fs::canonicalize(&candidate).unwrap_or_else(|_| candidate.clone());
        if !seen.insert(real) {
            continue;
        }
        let Some(version) = python_version(&candidate) else { continue };
        if !version.starts_with("3.") {
            continue; // An old pyenv Python 2 is not something we can make a project with.
        }
        let path = candidate.to_string_lossy().into_owned();
        let label = format!("{} ({version})", tilde_path(&path, &home));
        found.push(PythonFound { path, version, label });
    }
    // A stable sort keeps the search order (Homebrew first) for equal versions.
    found.sort_by(|a, b| version_numbers(&b.version).cmp(&version_numbers(&a.version)));
    found
}

/// Every path that may be a Python 3, in the order we prefer them. Not yet checked to run.
fn python_candidates(home: &Path) -> Vec<PathBuf> {
    let mut folders: Vec<PathBuf> = FIXED_PYTHON_FOLDERS.iter().map(PathBuf::from).collect();
    if let Some(path_var) = std::env::var_os("PATH") {
        folders.extend(std::env::split_paths(&path_var));
    }
    let mut candidates = Vec::new();
    for folder in folders {
        candidates.extend(python_programs_in(&folder));
    }
    candidates.extend(pyenv_pythons(home));
    candidates.extend(uv_pythons(home));
    candidates.extend(conda_base_pythons(home));
    candidates.push(PathBuf::from(APPLE_STUB_PYTHON));
    // Running Apple's stub without the developer tools opens an "Install" dialog, so skip it then.
    if !apple_developer_tools_installed() {
        candidates.retain(|path| path != Path::new(APPLE_STUB_PYTHON));
    }
    candidates
}

/// The `python3` and `python3.N` programs in one folder, sorted by name. Missing folder: none.
fn python_programs_in(folder: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(folder) else { return Vec::new() };
    let mut programs: Vec<PathBuf> = entries
        .flatten()
        .filter(|entry| is_python3_name(&entry.file_name().to_string_lossy()))
        .map(|entry| entry.path())
        .collect();
    programs.sort();
    programs
}

/// `~/.pyenv/versions/<version>/bin/python` for each version pyenv installed.
fn pyenv_pythons(home: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(home.join(".pyenv/versions")) else { return Vec::new() };
    let mut programs: Vec<PathBuf> = entries
        .flatten()
        .map(|entry| entry.path().join("bin/python"))
        .filter(|program| program.exists())
        .collect();
    programs.sort();
    programs
}

/// `~/.local/share/uv/python/<version>/bin/python3` for each Python uv installed, sorted by
/// folder name. uv keeps these out of PATH unless asked, so without this they would be missed.
fn uv_pythons(home: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(home.join(UV_PYTHONS_FOLDER)) else { return Vec::new() };
    let mut programs: Vec<PathBuf> = entries
        .flatten()
        .map(|entry| entry.path().join("bin/python3"))
        .filter(|program| program.exists())
        .collect();
    programs.sort();
    programs
}

/// The `python3` of Conda's base environment, for each usual Conda place that has one. It is
/// next to the `conda` program (`~/miniconda3/bin/python3`).
fn conda_base_pythons(home: &Path) -> Vec<PathBuf> {
    CONDA_PLACES
        .iter()
        .filter_map(|place| expand_tilde(place, home).parent().map(|bin| bin.join("python3")))
        .filter(|program| program.exists())
        .collect()
}

/// True for `python3` and `python3.12`, false for `python3-config` or `python3.12-intel64`,
/// which are helpers, not interpreters we want to list.
pub fn is_python3_name(name: &str) -> bool {
    if name == "python3" {
        return true;
    }
    match name.strip_prefix("python3.") {
        Some(minor) => !minor.is_empty() && minor.chars().all(|c| c.is_ascii_digit()),
        None => false,
    }
}

/// Runs `<python> --version` and returns the version, or None if it does not run.
pub fn python_version(python: &Path) -> Option<String> {
    let output = Command::new(python).arg("--version").output().ok()?;
    if !output.status.success() {
        return None;
    }
    // Python 3.4 and newer print to stdout; older ones printed to stderr, so read both.
    let text = format!("{}{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr));
    parse_python_version(&text)
}

/// Reads "Python 3.12.4" (as printed by `python --version`) and returns "3.12.4".
pub fn parse_python_version(text: &str) -> Option<String> {
    let version = text.trim().strip_prefix("Python ")?.split_whitespace().next()?;
    let starts_with_digit = version.chars().next().is_some_and(|c| c.is_ascii_digit());
    starts_with_digit.then(|| version.to_string())
}

/// "3.12.4" as numbers [3, 12, 4], so 3.10 sorts above 3.9 (text order would put it below).
/// A part like "0rc1" counts only its leading digits.
pub fn version_numbers(version: &str) -> Vec<u32> {
    version
        .split('.')
        .map(|part| part.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().unwrap_or(0))
        .collect()
}

/// True when Xcode or the Command Line Tools are installed (`xcode-select -p` succeeds).
fn apple_developer_tools_installed() -> bool {
    Command::new("/usr/bin/xcode-select")
        .arg("-p")
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

/// Finds Conda and lists its environments. No Conda, or a Conda that fails: an empty answer.
pub fn find_conda_envs() -> CondaInfo {
    let Some(conda) = find_conda() else { return CondaInfo { conda: None, envs: Vec::new() } };
    let envs = list_conda_envs(&conda).unwrap_or_default();
    CondaInfo { conda: Some(conda.to_string_lossy().into_owned()), envs }
}

/// The path of the `conda` program: first on PATH, then the usual install places.
pub fn find_conda() -> Option<PathBuf> {
    let home = home_folder();
    let on_path = std::env::var_os("PATH")
        .map(|path_var| std::env::split_paths(&path_var).map(|folder| folder.join("conda")).collect::<Vec<_>>())
        .unwrap_or_default();
    let usual = CONDA_PLACES.iter().map(|place| expand_tilde(place, &home));
    on_path.into_iter().chain(usual).find(|program| program.is_file())
}

/// Runs `conda env list --json` and turns each environment path into a `CondaEnv`.
fn list_conda_envs(conda: &Path) -> Option<Vec<CondaEnv>> {
    let output = Command::new(conda).args(["env", "list", "--json"]).output().ok()?;
    if !output.status.success() {
        return None;
    }
    let paths = parse_conda_env_paths(&String::from_utf8_lossy(&output.stdout))?;
    let base = conda_base(conda);
    let envs = paths
        .into_iter()
        .map(|path| {
            let version = python_version(&Path::new(&path).join("bin/python"));
            CondaEnv { name: conda_env_name(&path, base.as_deref()), path, version }
        })
        .collect();
    Some(envs)
}

/// Reads `{"envs": ["/path/a", "/path/b"]}`, the shape `conda env list --json` prints.
pub fn parse_conda_env_paths(json: &str) -> Option<Vec<String>> {
    let value: serde_json::Value = serde_json::from_str(json).ok()?;
    let envs = value.get("envs")?.as_array()?;
    Some(envs.iter().filter_map(|env| env.as_str().map(str::to_string)).collect())
}

/// Conda's root folder: `<base>/bin/conda` or `<base>/condabin/conda`, so two levels up.
fn conda_base(conda: &Path) -> Option<String> {
    Some(conda.parent()?.parent()?.to_string_lossy().into_owned())
}

/// `base` for the root environment, otherwise the last folder name (`.../envs/data` is `data`).
pub fn conda_env_name(path: &str, base: Option<&str>) -> String {
    if Some(path) == base {
        return "base".to_string();
    }
    Path::new(path).file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_else(|| path.to_string())
}

/// The person's home folder, from $HOME (always set for a macOS app). Falls back to "/".
pub fn home_folder() -> PathBuf {
    std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"))
}

/// "~/x" becomes "<home>/x"; any other path is returned unchanged.
pub fn expand_tilde(path: &str, home: &Path) -> PathBuf {
    match path.strip_prefix("~/") {
        Some(rest) => home.join(rest),
        None if path == "~" => home.to_path_buf(),
        None => PathBuf::from(path),
    }
}

/// "<home>/x" becomes "~/x" for labels, so they are short and do not show the user name.
pub fn tilde_path(path: &str, home: &Path) -> String {
    let home_text = home.to_string_lossy();
    match path.strip_prefix(home_text.as_ref()) {
        Some(rest) if rest.starts_with('/') && home_text != "/" => format!("~{rest}"),
        _ => path.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn python3_names_are_recognised() {
        assert!(is_python3_name("python3"));
        assert!(is_python3_name("python3.12"));
        assert!(!is_python3_name("python3-config"));
        assert!(!is_python3_name("python3.12-config"));
        assert!(!is_python3_name("python3."));
        assert!(!is_python3_name("python"));
    }

    #[test]
    fn version_text_is_parsed() {
        assert_eq!(parse_python_version("Python 3.12.4\n"), Some("3.12.4".to_string()));
        assert_eq!(parse_python_version("Python 3.13.0rc1"), Some("3.13.0rc1".to_string()));
        assert_eq!(parse_python_version("command not found"), None);
    }

    #[test]
    fn versions_sort_as_numbers() {
        assert!(version_numbers("3.10.1") > version_numbers("3.9.18"));
        assert_eq!(version_numbers("3.13.0rc1"), vec![3, 13, 0]);
    }

    #[test]
    fn conda_json_is_read() {
        let json = r#"{"envs": ["/Users/me/miniconda3", "/Users/me/miniconda3/envs/data"]}"#;
        let paths = parse_conda_env_paths(json).unwrap();
        assert_eq!(paths.len(), 2);
        assert_eq!(conda_env_name(&paths[0], Some("/Users/me/miniconda3")), "base");
        assert_eq!(conda_env_name(&paths[1], Some("/Users/me/miniconda3")), "data");
        assert_eq!(parse_conda_env_paths("not json"), None);
    }

    #[test]
    fn home_paths_shorten_and_expand() {
        let home = Path::new("/Users/me");
        assert_eq!(tilde_path("/Users/me/.pyenv/bin/python", home), "~/.pyenv/bin/python");
        assert_eq!(tilde_path("/Users/meg/python", home), "/Users/meg/python");
        assert_eq!(expand_tilde("~/Projects", home), PathBuf::from("/Users/me/Projects"));
        assert_eq!(expand_tilde("/opt/x", home), PathBuf::from("/opt/x"));
    }

    #[test]
    fn uv_and_conda_base_pythons_are_candidates() {
        let home = tempfile::tempdir().unwrap();
        let uv_python = home.path().join(".local/share/uv/python/cpython-3.12.7-macos-aarch64-none/bin/python3");
        let conda_python = home.path().join("miniconda3/bin/python3");
        for program in [&uv_python, &conda_python] {
            std::fs::create_dir_all(program.parent().unwrap()).unwrap();
            std::fs::write(program, "").unwrap();
        }
        // A uv folder without a Python in it (an unfinished download) is skipped.
        std::fs::create_dir_all(home.path().join(".local/share/uv/python/cpython-3.13.0-partial")).unwrap();
        assert_eq!(uv_pythons(home.path()), vec![uv_python.clone()]);
        // This computer's own Conda in /opt may show up too, so look for ours among them.
        assert!(conda_base_pythons(home.path()).contains(&conda_python));
        let candidates = python_candidates(home.path());
        assert!(candidates.contains(&uv_python) && candidates.contains(&conda_python));
    }

    #[test]
    fn detection_never_panics_and_lists_only_python3() {
        // Whatever this machine has, every entry must be a Python 3 with a version.
        for python in find_pythons() {
            assert!(python.version.starts_with("3."), "{python:?}");
        }
        let _ = find_conda_envs();
    }
}
