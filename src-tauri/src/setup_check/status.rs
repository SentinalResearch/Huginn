//! `setup_check` module, Rust half: looks at what is installed, for the Setup check's rows.
//!
//! Checks, in the order the screen shows them: a Python 3 on this Mac (with its version), which
//! helper tools are here (uv, Conda, Homebrew), the project's own environment, pytest in it,
//! Ruff, and basedpyright. (The model rows are checked by the UI,
//! which already holds the model settings.) It reuses the finders other modules use, so the
//! Setup check sees exactly what the checks and the language server will use:
//! `project_setup`'s Python detection and `checks`' environment and tool finder.
//!
//! Each item is "ok" (green), "warn" (amber: works but not fully, or needs a project first) or
//! "fail" (red), with one plain sentence and, when a Fix can install it, that Fix's exact command.
//! Looking never changes anything. Used by `setup_check_status` in setup_check.rs.

use super::install::{is_project_environment, plan_for, FixAction};
use super::machine::Machine;
use crate::checks::{bundled_program, find_on_search_path, find_project_tool, find_python, find_ruff, run_with_limit, Python};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Longest `python -c "import pytest"` may take. It is instant unless Python is broken.
const IMPORT_TIME_LIMIT: Duration = Duration::from_secs(20);

/// The program basedpyright installs for editors; the language_server module runs this one.
const BASEDPYRIGHT_PROGRAM: &str = "basedpyright-langserver";

/// One row of the Setup check.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    /// "ok", "warn" or "fail".
    pub state: &'static str,
    /// One plain sentence: what was found, or what is missing and why it matters.
    pub detail: String,
    /// The Fix button, when one can help.
    pub fix: Option<Fix>,
}

/// A Fix button: which action it asks for, and the exact command that action runs.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Fix {
    pub action: FixAction,
    pub command: String,
}

/// The newest Python found, for the `python = find("python3")` line.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FoundPython {
    /// Absolute path, e.g. "/opt/homebrew/bin/python3.13".
    pub path: String,
    /// "3.13.1".
    pub version: String,
}

/// Which helper tools this Mac has, for the `tools = detect("uv", "conda", "brew")` line. Each is
/// the program's path, or None. None of them is needed: Python's own venv and pip are enough.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Managers {
    pub uv: Option<String>,
    pub conda: Option<String>,
    pub brew: Option<String>,
    /// One plain sentence about what they mean for Huginn.
    pub detail: String,
}

/// Everything the Rust half checks (matches `SetupTools` in src/modules/setup_check/api.ts).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SetupTools {
    pub python: Item,
    /// The newest Python's path and version, or None when there is no Python 3.
    pub python_found: Option<FoundPython>,
    /// Ways to install Python, each with its exact command, when there is none. Empty otherwise.
    pub python_fixes: Vec<Fix>,
    /// uv, Conda and Homebrew.
    pub managers: Managers,
    pub environment: Item,
    pub pytest: Item,
    pub ruff: Item,
    pub basedpyright: Item,
    /// This Mac's memory in bytes, to suggest a Mentor model that fits. None if unknown.
    pub memory_bytes: Option<u64>,
}

/// Checks everything for the project at `root` (None: no project open yet).
/// Side effects: runs `<python> -c "import pytest"` (and `import pip`) in the project's Python.
/// Never fails.
pub fn check(root: Option<&Path>, machine: &Machine) -> SetupTools {
    let python_found = match (machine.pythons.first(), &machine.python_version) {
        (Some(path), Some(version)) => Some(FoundPython { path: path.to_string_lossy().into_owned(), version: version.clone() }),
        _ => None,
    };
    let common = |environment, pytest, ruff, basedpyright| SetupTools {
        python: python_item(machine),
        python_found: python_found.clone(),
        python_fixes: python_fixes(machine),
        managers: managers(machine),
        environment,
        pytest,
        ruff,
        basedpyright,
        memory_bytes: memory_bytes(),
    };
    let Some(root) = root else {
        let waiting = || item("warn", "Open or create a project to check this.", None);
        let path_python = Python { path: PathBuf::from("python3"), label: "python3".into() };
        return common(waiting(), waiting(), ruff_item(Path::new("/"), &path_python), basedpyright_item(None, &path_python, machine));
    };
    let project_python = find_python(root);
    let has_environment = is_project_environment(&project_python);
    common(
        environment_item(root, &project_python, has_environment, machine),
        pytest_item(root, &project_python, has_environment, machine),
        ruff_item(root, &project_python),
        basedpyright_item(Some(root), &project_python, machine),
    )
}

/// Builds an item.
fn item(state: &'static str, detail: &str, fix: Option<Fix>) -> Item {
    Item { state, detail: detail.to_string(), fix }
}

/// The Fix for `action`, when a plan exists for it.
fn fix_for(action: FixAction, root: Option<&Path>, machine: &Machine) -> Option<Fix> {
    let plan = plan_for(action, root, machine).ok()?;
    Some(Fix { action, command: plan.shown() })
}

/// Python 3 on this Mac. Without it nothing can run. The Fix is Apple's Command Line Tools
/// installer (`xcode-select --install`); the UI also offers python.org's download page.
fn python_item(machine: &Machine) -> Item {
    match machine.pythons.first() {
        Some(path) => item("ok", &format!("Found {}.", path.display()), None),
        None => item(
            "fail",
            "No Python 3 was found. Install Apple's Command Line Tools or Python from python.org, then check again.",
            fix_for(FixAction::InstallCommandLineTools, None, machine),
        ),
    }
}

/// The ways to install Python on a Mac that has none: Apple's tools, and Homebrew or uv if here.
fn python_fixes(machine: &Machine) -> Vec<Fix> {
    if !machine.pythons.is_empty() {
        return Vec::new();
    }
    let actions = [FixAction::InstallCommandLineTools, FixAction::BrewInstallPython, FixAction::UvInstallPython];
    actions.into_iter().filter_map(|action| fix_for(action, None, machine)).collect()
}

/// uv, Conda and Homebrew: which are here, and what Huginn does with them.
pub fn managers(machine: &Machine) -> Managers {
    let text = |path: &Option<PathBuf>| path.as_ref().map(|path| path.to_string_lossy().into_owned());
    let detail = match (&machine.uv, &machine.conda, &machine.brew) {
        (None, None, None) => "None of them, and that's fine: Python's own venv and pip are enough.",
        (Some(_), _, _) => "uv found · installs go through uv, which is faster.",
        (None, Some(_), _) => "Conda found · New project can make a Conda environment.",
        (None, None, Some(_)) => "Homebrew found · its Python stays untouched (PEP 668), installs go into environments.",
    };
    Managers { uv: text(&machine.uv), conda: text(&machine.conda), brew: text(&machine.brew), detail: detail.to_string() }
}

/// The project's own environment (a `.venv` or Conda env), where its packages go.
fn environment_item(root: &Path, python: &Python, has_environment: bool, machine: &Machine) -> Item {
    if has_environment {
        return item("ok", &format!("The project uses {} ({}).", python.label, python.path.display()), None);
    }
    let fix = if root.join(".venv").exists() { None } else { fix_for(FixAction::MakeVenv, Some(root), machine) };
    item("fail", "The project has no environment of its own, so its packages would mix with other projects.", fix)
}

/// pytest in the project's Python, for the Tests tab.
fn pytest_item(root: &Path, python: &Python, has_environment: bool, machine: &Machine) -> Item {
    let imports = run_with_limit(&python.path, &["-c", "import pytest"], root, IMPORT_TIME_LIMIT).map(|output| output.exit_code == Some(0)).unwrap_or(false);
    if imports {
        return item("ok", &format!("pytest is installed in {}.", python.label), None);
    }
    if !has_environment {
        return item("fail", "pytest needs the project's environment first.", None);
    }
    item("fail", "pytest is not installed, so the Tests tab can't run tests.", fix_for(FixAction::InstallPytest, Some(root), machine))
}

/// Ruff, for the Problems tab and formatting. The bundled copy counts as found.
fn ruff_item(root: &Path, python: &Python) -> Item {
    match find_ruff(root, python) {
        Some(path) if Some(&path) == bundled_program("ruff").as_ref() => item("ok", "Using the Ruff that comes with Huginn.", None),
        Some(path) => item("ok", &format!("Found {}.", path.display()), None),
        None => item("warn", "Ruff was not found, so problems aren't checked. (A Huginn build includes it; a development build needs `npm run fetch-ruff`.)", None),
    }
}

/// basedpyright, for hover, go to definition, rename and type errors. Looked for in the project
/// (when one is open), on the search path, and in Huginn's tools environment. The Fix installs
/// into the project's environment, else with uv, else into Huginn's tools environment.
fn basedpyright_item(root: Option<&Path>, python: &Python, machine: &Machine) -> Item {
    let found = match root {
        Some(root) => find_project_tool(root, python, BASEDPYRIGHT_PROGRAM),
        None => find_on_search_path(BASEDPYRIGHT_PROGRAM),
    };
    if let Some(path) = found {
        return item("ok", &format!("Found {}.", path.display()), None);
    }
    let fix = fix_for(FixAction::InstallBasedpyright, root, machine).or_else(|| fix_for(FixAction::InstallBasedpyrightTools, root, machine));
    let detail = if fix.is_some() {
        "basedpyright is not installed, so hover, go to definition and type errors are off."
    } else {
        "basedpyright is not installed. Install Python first, then it can be installed with one click."
    };
    item("warn", detail, fix)
}

/// This Mac's memory, from `sysctl -n hw.memsize` (bytes). None when it can't be read.
fn memory_bytes() -> Option<u64> {
    let output = std::process::Command::new("/usr/sbin/sysctl").args(["-n", "hw.memsize"]).output().ok()?;
    String::from_utf8_lossy(&output.stdout).trim().parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn no_tools() -> Machine {
        Machine::default()
    }

    #[test]
    fn without_a_project_the_project_rows_wait() {
        let tools = check(None, &no_tools());
        assert_eq!(tools.python.state, "fail");
        assert_eq!(tools.python.fix.unwrap().command, "/usr/bin/xcode-select --install");
        assert_eq!(tools.python_found, None);
        assert_eq!(tools.environment.state, "warn");
        assert!(tools.environment.detail.contains("Open or create a project"));
    }

    #[test]
    fn the_newest_python_is_reported_with_its_version() {
        let machine = Machine { pythons: vec![PathBuf::from("/opt/homebrew/bin/python3.13")], python_version: Some("3.13.1".into()), ..Machine::default() };
        let tools = check(None, &machine);
        assert_eq!(tools.python.state, "ok");
        assert_eq!(tools.python_found, Some(FoundPython { path: "/opt/homebrew/bin/python3.13".into(), version: "3.13.1".into() }));
    }

    #[test]
    fn helper_tools_are_named_and_none_is_fine() {
        assert!(managers(&no_tools()).detail.contains("venv and pip are enough"));
        let with_uv = Machine { uv: Some(PathBuf::from("/Users/me/.local/bin/uv")), brew: Some(PathBuf::from("/opt/homebrew/bin/brew")), ..Machine::default() };
        let found = managers(&with_uv);
        assert_eq!(found.uv.as_deref(), Some("/Users/me/.local/bin/uv"));
        assert_eq!(found.conda, None);
        assert!(found.detail.starts_with("uv found"));
    }

    #[test]
    fn python_can_be_installed_with_the_tools_that_are_here() {
        let count = |machine: &Machine| python_fixes(machine).len();
        assert_eq!(count(&no_tools()), 1);
        let both = Machine { brew: Some("/opt/homebrew/bin/brew".into()), uv: Some("/u/uv".into()), ..no_tools() };
        assert_eq!(count(&both), 3);
        assert_eq!(count(&Machine { pythons: vec!["/usr/bin/python3".into()], ..both }), 0);
    }

    #[test]
    fn a_project_without_venv_offers_to_make_one() {
        let dir = tempfile::tempdir().unwrap();
        let machine = Machine { pythons: vec![PathBuf::from("/opt/homebrew/bin/python3.13")], ..Machine::default() };
        let tools = check(Some(dir.path()), &machine);
        assert_eq!(tools.environment.state, "fail");
        assert_eq!(tools.environment.fix.unwrap().command, "/opt/homebrew/bin/python3.13 -m venv .venv");
        // pytest can't be installed until the environment exists.
        assert_eq!(tools.pytest.fix, None);
    }

    #[test]
    fn a_venv_without_pytest_offers_the_pip_command() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join(".venv/bin")).unwrap();
        fs::write(dir.path().join(".venv/pyvenv.cfg"), "home = /usr/bin\n").unwrap();
        // An empty file is not a working Python, so "import pytest" fails: exactly the missing case.
        fs::write(dir.path().join(".venv/bin/python"), "").unwrap();
        let tools = check(Some(dir.path()), &no_tools());
        assert_eq!(tools.environment.state, "ok");
        assert_eq!(tools.pytest.fix.unwrap().command, ".venv/bin/python -m pip install pytest");
        // basedpyright may already be on this machine's PATH; only a missing one gets the Fix.
        if tools.basedpyright.state != "ok" {
            assert_eq!(tools.basedpyright.fix.unwrap().command, ".venv/bin/python -m pip install basedpyright");
        }
    }

    #[test]
    fn memory_is_read_on_a_mac() {
        if cfg!(target_os = "macos") {
            assert!(memory_bytes().unwrap() > 1_000_000_000);
        }
    }
}
