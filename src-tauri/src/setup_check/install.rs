//! `setup_check` module, Rust half: the Fix buttons that install something, and nothing else.
//!
//! Each Fix is a fixed plan: the exact program and arguments, worked out here from the project.
//! `plan_for` makes the plan; the Setup check shows `Plan::shown` next to the button, and
//! `setup_install` (setup_check.rs) runs the very same plan, only on the person's click. So what
//! the person reads is what runs. Only the actions in `FixAction` exist: the UI cannot ask for
//! any other package or command.
//!
//! Where things go:
//! - pytest, Ruff, basedpyright: `<project python> -m pip install <package>`, into the project's
//!   own environment (`.venv` or Conda). Never into the Mac's system Python: Homebrew's refuses
//!   (PEP 668), and it would change other projects.
//! - basedpyright without a project environment: `uv tool install basedpyright` when uv is
//!   installed (it puts the program in ~/.local/bin, which the language_server finds).
//! - The environment itself: `<python3> -m venv .venv` in the project folder.
//!
//! Used by setup_check.rs (commands) and status.rs (to attach a Fix to each missing item).

use crate::checks::{find_python, run_with_limit, Python};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Longest an install may take. pip downloads basedpyright's bundled Node (about 40 MB), which
/// takes a minute or two on a slow line; ten minutes means something is stuck.
pub const INSTALL_TIME_LIMIT: Duration = Duration::from_secs(600);

/// How many characters of the tool's output are returned. Enough for pip's last lines.
const OUTPUT_TAIL_CHARS: usize = 1200;

/// What a Fix button may do. The UI sends one of these names; nothing else can be run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FixAction {
    /// `python3 -m venv .venv` in the project folder.
    MakeVenv,
    InstallPytest,
    InstallRuff,
    InstallBasedpyright,
}

/// One install, ready to run: the program, its arguments and the folder it runs in.
#[derive(Debug, Clone, PartialEq)]
pub struct Plan {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub folder: PathBuf,
}

impl Plan {
    /// The command as the person reads it, with paths inside the project shortened:
    /// ".venv/bin/python -m pip install pytest".
    pub fn shown(&self) -> String {
        let program = self.program.strip_prefix(&self.folder).unwrap_or(&self.program);
        std::iter::once(program.to_string_lossy().into_owned()).chain(self.args.iter().cloned()).collect::<Vec<_>>().join(" ")
    }
}

/// What an install did, for the UI.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstallResult {
    /// The command that ran (the same text the Fix button showed).
    pub command: String,
    pub ok: bool,
    /// The last part of what the tool printed, so a failure can be read.
    pub output: String,
}

/// Works out the plan for `action` in the project at `root`.
/// Errors (a sentence for the UI): no environment to install into, or no Python to make one with.
pub fn plan_for(action: FixAction, root: &Path, pythons: &[PathBuf], uv: Option<&Path>) -> Result<Plan, String> {
    let folder = root.to_path_buf();
    if action == FixAction::MakeVenv {
        let python = pythons.first().ok_or("No Python 3 was found on this Mac, so there is nothing to make the environment with.")?;
        return Ok(Plan { program: python.clone(), args: words(&["-m", "venv", ".venv"]), folder });
    }
    let python = find_python(root);
    if is_project_environment(&python) {
        return Ok(Plan { program: python.path, args: words(&["-m", "pip", "install", package_of(action)]), folder });
    }
    match (action, uv) {
        (FixAction::InstallBasedpyright, Some(uv)) => Ok(Plan { program: uv.to_path_buf(), args: words(&["tool", "install", "basedpyright"]), folder }),
        _ => Err("The project has no environment of its own to install into. Make its .venv first.".to_string()),
    }
}

/// Runs a plan and reports what happened. Side effects: whatever the plan installs (pip and uv
/// download packages from PyPI through the person's own tools). Never fails: problems are `ok: false`.
pub fn run_plan(plan: &Plan) -> InstallResult {
    let args: Vec<&str> = plan.args.iter().map(String::as_str).collect();
    let command = plan.shown();
    match run_with_limit(&plan.program, &args, &plan.folder, INSTALL_TIME_LIMIT) {
        Ok(output) if output.timed_out => InstallResult { command, ok: false, output: "It ran longer than 10 minutes and was stopped.".to_string() },
        Ok(output) => {
            let printed = format!("{}\n{}", output.stdout, output.stderr);
            InstallResult { command, ok: output.exit_code == Some(0), output: tail(&printed) }
        }
        Err(error) => InstallResult { command, ok: false, output: format!("It could not start: {error}") },
    }
}

/// The PyPI package each install action asks pip for.
fn package_of(action: FixAction) -> &'static str {
    match action {
        FixAction::InstallPytest => "pytest",
        FixAction::InstallRuff => "ruff",
        FixAction::InstallBasedpyright => "basedpyright",
        FixAction::MakeVenv => unreachable!("MakeVenv is planned before packages"),
    }
}

/// True when `python` is the project's own (from `.learneditor.json` or its `.venv`, not the
/// plain `python3` on PATH, which may be someone's Conda base) and lives in an environment.
/// Only such a Python may receive packages from a Fix.
pub fn is_project_environment(python: &Python) -> bool {
    // `find_python` labels its PATH fallback "python3"; any other label came from the project.
    python.label != "python3" && in_environment(python)
}

/// True when `python` lives in a virtual environment (`pyvenv.cfg`) or a Conda environment
/// (`conda-meta`), the only places a Fix may install into.
pub fn in_environment(python: &Python) -> bool {
    let Some(environment) = python.path.parent().and_then(Path::parent) else { return false };
    environment.join("pyvenv.cfg").exists() || environment.join("conda-meta").is_dir()
}

/// Turns fixed words into owned arguments.
fn words(list: &[&str]) -> Vec<String> {
    list.iter().map(|word| word.to_string()).collect()
}

/// The last `OUTPUT_TAIL_CHARS` characters of some output, trimmed.
fn tail(text: &str) -> String {
    let text = text.trim();
    let count = text.chars().count();
    text.chars().skip(count.saturating_sub(OUTPUT_TAIL_CHARS)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// A project folder with a fake `.venv` (just the marker file and an empty python).
    fn project_with_venv() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join(".venv/bin")).unwrap();
        fs::write(dir.path().join(".venv/pyvenv.cfg"), "home = /usr/bin\n").unwrap();
        fs::write(dir.path().join(".venv/bin/python"), "").unwrap();
        dir
    }

    #[test]
    fn packages_go_into_the_project_venv() {
        let dir = project_with_venv();
        let plan = plan_for(FixAction::InstallPytest, dir.path(), &[], None).unwrap();
        assert_eq!(plan.shown(), ".venv/bin/python -m pip install pytest");
    }

    #[test]
    fn without_an_environment_nothing_is_installed_into_system_python() {
        let dir = tempfile::tempdir().unwrap();
        let error = plan_for(FixAction::InstallRuff, dir.path(), &[], None).unwrap_err();
        assert!(error.contains(".venv"), "{error}");
    }

    #[test]
    fn basedpyright_can_use_uv_without_an_environment() {
        let dir = tempfile::tempdir().unwrap();
        let plan = plan_for(FixAction::InstallBasedpyright, dir.path(), &[], Some(Path::new("/Users/me/.local/bin/uv"))).unwrap();
        assert_eq!(plan.shown(), "/Users/me/.local/bin/uv tool install basedpyright");
    }

    #[test]
    fn a_venv_is_made_with_the_newest_python() {
        let dir = tempfile::tempdir().unwrap();
        let pythons = [PathBuf::from("/opt/homebrew/bin/python3.13"), PathBuf::from("/usr/bin/python3")];
        let plan = plan_for(FixAction::MakeVenv, dir.path(), &pythons, None).unwrap();
        assert_eq!(plan.shown(), "/opt/homebrew/bin/python3.13 -m venv .venv");
        assert!(plan_for(FixAction::MakeVenv, dir.path(), &[], None).is_err());
    }

    #[test]
    fn a_failed_command_is_reported_not_raised() {
        let dir = tempfile::tempdir().unwrap();
        let plan = Plan { program: PathBuf::from("/no/such/program"), args: vec![], folder: dir.path().to_path_buf() };
        let result = run_plan(&plan);
        assert!(!result.ok);
        assert!(result.output.contains("could not start"));
    }

    #[test]
    fn the_ui_names_actions_in_camel_case() {
        let action: FixAction = serde_json::from_str("\"installBasedpyright\"").unwrap();
        assert_eq!(action, FixAction::InstallBasedpyright);
        assert!(serde_json::from_str::<FixAction>("\"rm -rf\"").is_err());
    }
}
