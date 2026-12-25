//! `setup_check` module, Rust half: the Fix buttons that install something, and nothing else.
//!
//! Each Fix is a fixed plan: one or two exact commands (program, arguments, folder), worked out
//! here from the project and from what this Mac has (`Machine`). `plan_for` makes the plan; the
//! Setup check shows `Plan::shown` before anything runs, and `setup_install` (setup_check.rs)
//! runs the very same plan, only on the person's click (a button, or Tab on the line's grey
//! suggestion). So what the person reads is what runs. Only the actions in `FixAction` exist:
//! the UI cannot ask for any other package or command.
//!
//! Where things go:
//! - pytest, Ruff, basedpyright with a project environment (`.venv` or Conda): into it.
//!   - `<env python> -m pip install <package>` when the environment has pip;
//!   - `uv pip install --python <env python> <package>` when it has no pip (a `uv venv` has
//!     none) and uv is installed;
//!   - otherwise `<env python> -m ensurepip`, then the pip install.
//!
//!   Never into the Mac's system Python: Homebrew's refuses (PEP 668), and it would change
//!   other projects.
//! - basedpyright without a project environment: `uv tool install basedpyright` when uv is
//!   installed (it puts the program in ~/.local/bin). Without uv, the separate action
//!   `InstallBasedpyrightTools` makes Huginn's own tools environment
//!   (~/Library/Application Support/Huginn/tools) with `<newest python3> -m venv` and installs
//!   basedpyright there. The checks module and the language server look there too.
//! - debugpy (stepping through code): into Huginn's own folder, one per Python version, with the
//!   project's pip or uv and `--target`. Never into the project (see debugger.rs).
//! - The environment itself: `<python3> -m venv .venv` in the project folder.
//! - No Python at all, as the person chooses: `brew install python` or `uv python install` when
//!   that tool is here, or `xcode-select --install`, which opens Apple's own installer for the
//!   Command Line Tools (they include Python 3). It needs no Apple account.
//!
//! Used by setup_check.rs (commands) and status.rs (to attach a Fix to each missing item).

use super::machine::Machine;
use crate::checks::{find_python, run_with_limit, run_with_lines, LineListener, Python};
use crate::debugger::debugpy_folder;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Longest one command of an install may take. pip downloads basedpyright's bundled Node (about
/// 40 MB), which takes a minute or two on a slow line; ten minutes means something is stuck.
pub const INSTALL_TIME_LIMIT: Duration = Duration::from_secs(600);

/// Longest `python -c "import pip"` may take. It is instant unless Python is broken.
const PIP_CHECK_TIME_LIMIT: Duration = Duration::from_secs(20);

/// How many characters of the tools' output are returned. Enough for pip's last lines.
const OUTPUT_TAIL_CHARS: usize = 1200;

/// Apple's program that installs the Command Line Tools (and with them Python 3).
const XCODE_SELECT: &str = "/usr/bin/xcode-select";

/// What a Fix may do. The UI sends one of these names; nothing else can be run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FixAction {
    /// `python3 -m venv .venv` in the project folder.
    MakeVenv,
    InstallPytest,
    InstallRuff,
    /// Into the project's environment, or with `uv tool install` when it has none.
    InstallBasedpyright,
    /// Into Huginn's own tools environment, made first with `python3 -m venv` if needed.
    InstallBasedpyrightTools,
    /// debugpy, for stepping through code: into Huginn's own folder for this Python version.
    InstallDebugpy,
    /// `xcode-select --install`: Apple's Command Line Tools, which bring Python 3.
    InstallCommandLineTools,
    /// `brew install python`, when Homebrew is here.
    BrewInstallPython,
    /// `uv python install`, when uv is here: a Python uv keeps for itself.
    UvInstallPython,
}

/// One command of a plan: the program, its arguments and the folder it runs in.
#[derive(Debug, Clone, PartialEq)]
pub struct Step {
    pub program: PathBuf,
    pub args: Vec<String>,
    /// The project folder for project plans; another existing folder otherwise.
    pub folder: PathBuf,
    /// True for project plans: a program inside the project is shown relative to it.
    pub in_project: bool,
}

impl Step {
    /// The command as the person reads it. In a project, its paths are shortened
    /// (".venv/bin/python -m pip install pytest"); words with spaces are quoted.
    pub fn shown(&self) -> String {
        let short = if self.in_project { self.program.strip_prefix(&self.folder).ok() } else { None };
        let program = short.unwrap_or(&self.program).to_string_lossy().into_owned();
        std::iter::once(program).chain(self.args.iter().cloned()).map(|word| quoted(&word)).collect::<Vec<_>>().join(" ")
    }
}

/// One install, ready to run: its commands, in order. A later one runs only when the earlier
/// ones succeeded.
#[derive(Debug, Clone, PartialEq)]
pub struct Plan {
    pub steps: Vec<Step>,
}

impl Plan {
    /// The whole plan as the person reads it, the commands joined with " && " like a shell.
    pub fn shown(&self) -> String {
        self.steps.iter().map(Step::shown).collect::<Vec<_>>().join(" && ")
    }
}

/// What an install did, for the UI.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstallResult {
    /// The command that ran (the same text the Fix showed).
    pub command: String,
    pub ok: bool,
    /// The last part of what the tools printed, so a failure can be read.
    pub output: String,
}

/// Works out the plan for `action`, for the project at `root` (None: no project open).
/// Errors (a sentence for the UI): no environment to install into, or no Python to make one with.
/// Side effects: may run `<env python> -c "import pip"` to see whether the environment has pip.
pub fn plan_for(action: FixAction, root: Option<&Path>, machine: &Machine) -> Result<Plan, String> {
    match action {
        FixAction::InstallCommandLineTools => Ok(Plan { steps: vec![outside_step(Path::new(XCODE_SELECT), &["--install"], Path::new("/"))] }),
        FixAction::BrewInstallPython => outside_plan(machine.brew.as_deref(), &["install", "python"], "Homebrew is not installed."),
        FixAction::UvInstallPython => outside_plan(machine.uv.as_deref(), &["python", "install"], "uv is not installed."),
        FixAction::InstallBasedpyrightTools => tools_environment_plan(machine),
        FixAction::InstallDebugpy => debugpy_plan(root.ok_or("Open a project first.")?, machine),
        FixAction::MakeVenv => {
            let root = root.ok_or("Open or create a project first: the environment goes in its folder.")?;
            let python = machine.pythons.first().ok_or("No Python 3 was found on this Mac, so there is nothing to make the environment with.")?;
            Ok(single(python, &["-m", "venv", ".venv"], root))
        }
        _ => package_plan(action, root, machine),
    }
}

/// A plan of one command outside any project, or the sentence `missing` without the program.
fn outside_plan(program: Option<&Path>, args: &[&str], missing: &str) -> Result<Plan, String> {
    let program = program.ok_or(missing)?;
    Ok(Plan { steps: vec![outside_step(program, args, Path::new("/"))] })
}

/// pytest, Ruff or basedpyright: into the project's environment, or basedpyright through uv.
fn package_plan(action: FixAction, root: Option<&Path>, machine: &Machine) -> Result<Plan, String> {
    let package = package_of(action);
    if let Some(root) = root {
        let python = find_python(root);
        if is_project_environment(&python) {
            return Ok(environment_install(&python.path, package, root, machine.uv.as_deref(), has_pip(&python.path, root)));
        }
    }
    match (action, machine.uv.as_deref()) {
        (FixAction::InstallBasedpyright, Some(uv)) => Ok(Plan { steps: vec![outside_step(uv, &["tool", "install", "basedpyright"], root.unwrap_or(Path::new("/")))] }),
        _ if root.is_none() => Err("Open or create a project first: packages go into its own environment.".to_string()),
        _ => Err("The project has no environment of its own to install into. Make its .venv first.".to_string()),
    }
}

/// The plan that installs `package` into the environment of `python`. With pip: pip. Without
/// pip (a `uv venv`): uv when there is one, else `ensurepip` first.
fn environment_install(python: &Path, package: &str, folder: &Path, uv: Option<&Path>, has_pip: bool) -> Plan {
    if has_pip {
        return single(python, &["-m", "pip", "install", package], folder);
    }
    if let Some(uv) = uv {
        // `--python` points uv at the project's environment; the path is shown in full on purpose.
        let python_text = python.to_string_lossy().into_owned();
        return single(uv, &["pip", "install", "--python", &python_text, package], folder);
    }
    Plan { steps: vec![step(python, &["-m", "ensurepip"], folder), step(python, &["-m", "pip", "install", package], folder)] }
}

/// basedpyright into Huginn's own tools environment, making it first when it is not there yet.
fn tools_environment_plan(machine: &Machine) -> Result<Plan, String> {
    let tools = machine.tools_dir.as_deref().ok_or("Huginn could not find your home folder to keep its tools in.")?;
    let tools_python = tools.join("bin/python");
    // Run from the folder that holds the tools environment's parent (it exists: it is in ~/Library).
    let folder = tools.parent().and_then(Path::parent).unwrap_or(Path::new("/"));
    let mut steps = Vec::new();
    if !tools_python.exists() {
        let python = machine.pythons.first().ok_or("No Python 3 was found on this Mac to make Huginn's tools environment with.")?;
        let tools_text = tools.to_string_lossy().into_owned();
        steps.push(outside_step(python, &["-m", "venv", &tools_text], folder));
    }
    steps.push(outside_step(&tools_python, &["-m", "pip", "install", "basedpyright"], folder));
    Ok(Plan { steps })
}

/// debugpy into Huginn's own folder (`--target`), so the person's environment stays as it is and
/// a Python that takes no packages (Homebrew's, a `uv venv`) can be stepped through too.
fn debugpy_plan(root: &Path, machine: &Machine) -> Result<Plan, String> {
    let python = find_python(root).path;
    let target = debugpy_folder(&python, root)?.to_string_lossy().into_owned();
    if has_pip(&python, root) {
        return Ok(single(&python, &["-m", "pip", "install", "--upgrade", "--target", &target, "debugpy"], root));
    }
    let uv = machine.uv.as_deref().ok_or("This project's Python has no pip, and uv is not installed, so debugpy can't be installed.")?;
    Ok(single(uv, &["pip", "install", "--python", &python.to_string_lossy(), "--target", &target, "debugpy"], root))
}

/// Runs a plan's commands in order and reports what happened. Stops at the first that fails.
/// `on_line` hears each line the tools print, while they run.
/// Side effects: whatever the plan installs (pip and uv download packages from PyPI through the
/// person's own tools; `xcode-select --install` opens Apple's installer). Never fails:
/// problems are `ok: false` with the tools' last words.
pub fn run_plan(plan: &Plan, on_line: LineListener) -> InstallResult {
    let command = plan.shown();
    let mut printed = String::new();
    for step in &plan.steps {
        let (ok, output) = run_step(step, on_line.clone());
        printed.push_str(&output);
        printed.push('\n');
        if !ok {
            return InstallResult { command, ok: false, output: tail(&printed) };
        }
    }
    InstallResult { command, ok: true, output: tail(&printed) }
}

/// Runs one command: (it succeeded, what it printed or why it could not run).
fn run_step(step: &Step, on_line: LineListener) -> (bool, String) {
    let args: Vec<&str> = step.args.iter().map(String::as_str).collect();
    match run_with_lines(&step.program, &args, &step.folder, INSTALL_TIME_LIMIT, on_line) {
        Ok(output) if output.timed_out => (false, format!("{} ran longer than 10 minutes and was stopped.", step.shown())),
        Ok(output) => (output.exit_code == Some(0), format!("{}\n{}", output.stdout, output.stderr)),
        Err(error) => (false, format!("{} could not start: {error}", step.shown())),
    }
}

/// True when `python` can import pip. A Python that cannot even run counts as having pip: the
/// pip command will then say what is wrong, which is clearer than a guess here.
fn has_pip(python: &Path, folder: &Path) -> bool {
    match run_with_limit(python, &["-c", "import pip"], folder, PIP_CHECK_TIME_LIMIT) {
        Ok(output) => output.timed_out || output.exit_code == Some(0),
        Err(_) => true,
    }
}

/// The PyPI package each install action asks for.
fn package_of(action: FixAction) -> &'static str {
    match action {
        FixAction::InstallPytest => "pytest",
        FixAction::InstallRuff => "ruff",
        _ => "basedpyright",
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

/// One command from fixed words, run in the project folder `folder`.
fn step(program: &Path, args: &[&str], folder: &Path) -> Step {
    Step { program: program.to_path_buf(), args: args.iter().map(|word| word.to_string()).collect(), folder: folder.to_path_buf(), in_project: true }
}

/// One command run outside any project (in `folder`), shown with full paths.
fn outside_step(program: &Path, args: &[&str], folder: &Path) -> Step {
    Step { in_project: false, ..step(program, args, folder) }
}

/// A plan of one command in the project folder `folder`.
fn single(program: &Path, args: &[&str], folder: &Path) -> Plan {
    Plan { steps: vec![step(program, args, folder)] }
}

/// A word as a shell would need it: in double quotes when it has a space
/// ("~/Library/Application Support/..."), unchanged otherwise.
fn quoted(word: &str) -> String {
    if word.contains(' ') { format!("\"{word}\"") } else { word.to_string() }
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
    use std::os::unix::fs::PermissionsExt;

    /// A project folder with a fake `.venv` (the marker file and an empty, unrunnable python).
    fn project_with_venv() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join(".venv/bin")).unwrap();
        fs::write(dir.path().join(".venv/pyvenv.cfg"), "home = /usr/bin\n").unwrap();
        fs::write(dir.path().join(".venv/bin/python"), "").unwrap();
        dir
    }

    /// Makes the fake `.venv` python a script that runs but cannot import pip, like `uv venv`'s.
    fn without_pip(dir: &Path) {
        let python = dir.join(".venv/bin/python");
        fs::write(&python, "#!/bin/sh\nexit 1\n").unwrap();
        fs::set_permissions(&python, fs::Permissions::from_mode(0o755)).unwrap();
    }

    fn machine(pythons: &[&str], uv: Option<&str>) -> Machine {
        Machine { pythons: pythons.iter().map(PathBuf::from).collect(), uv: uv.map(PathBuf::from), ..Machine::default() }
    }

    #[test]
    fn packages_go_into_the_project_venv() {
        let dir = project_with_venv();
        let plan = plan_for(FixAction::InstallPytest, Some(dir.path()), &machine(&[], None)).unwrap();
        assert_eq!(plan.shown(), ".venv/bin/python -m pip install pytest");
    }

    #[test]
    fn a_venv_without_pip_uses_uv_when_there_is_one() {
        let dir = project_with_venv();
        without_pip(dir.path());
        let plan = plan_for(FixAction::InstallPytest, Some(dir.path()), &machine(&[], Some("/Users/me/.local/bin/uv"))).unwrap();
        let python = dir.path().join(".venv/bin/python");
        assert_eq!(plan.shown(), format!("/Users/me/.local/bin/uv pip install --python {} pytest", python.display()));
    }

    #[test]
    fn a_venv_without_pip_or_uv_gets_ensurepip_first() {
        let dir = project_with_venv();
        without_pip(dir.path());
        let plan = plan_for(FixAction::InstallRuff, Some(dir.path()), &machine(&[], None)).unwrap();
        assert_eq!(plan.shown(), ".venv/bin/python -m ensurepip && .venv/bin/python -m pip install ruff");
    }

    #[test]
    fn without_an_environment_nothing_is_installed_into_system_python() {
        let dir = tempfile::tempdir().unwrap();
        let error = plan_for(FixAction::InstallRuff, Some(dir.path()), &machine(&[], None)).unwrap_err();
        assert!(error.contains(".venv"), "{error}");
        let error = plan_for(FixAction::InstallPytest, None, &machine(&["/usr/bin/python3"], None)).unwrap_err();
        assert!(error.contains("project"), "{error}");
    }

    #[test]
    fn basedpyright_can_use_uv_without_an_environment() {
        let plan = plan_for(FixAction::InstallBasedpyright, None, &machine(&[], Some("/Users/me/.local/bin/uv"))).unwrap();
        assert_eq!(plan.shown(), "/Users/me/.local/bin/uv tool install basedpyright");
    }

    #[test]
    fn basedpyright_without_uv_goes_into_huginns_tools_environment() {
        let home = tempfile::tempdir().unwrap();
        let tools = home.path().join("Library/Application Support/Huginn/tools");
        let machine = Machine { tools_dir: Some(tools.clone()), ..machine(&["/opt/homebrew/bin/python3.13"], None) };
        let plan = plan_for(FixAction::InstallBasedpyrightTools, None, &machine).unwrap();
        assert_eq!(
            plan.shown(),
            format!("/opt/homebrew/bin/python3.13 -m venv \"{0}\" && \"{0}/bin/python\" -m pip install basedpyright", tools.display())
        );
        // Once the tools environment exists, only the install is left.
        fs::create_dir_all(tools.join("bin")).unwrap();
        fs::write(tools.join("bin/python"), "").unwrap();
        assert_eq!(plan_for(FixAction::InstallBasedpyrightTools, None, &machine).unwrap().steps.len(), 1);
        // No Python to make it with: an error, not a plan.
        let bare = Machine { tools_dir: Some(home.path().join("other")), ..Machine::default() };
        assert!(plan_for(FixAction::InstallBasedpyrightTools, None, &bare).is_err());
    }

    #[test]
    fn no_python_offers_apples_command_line_tools() {
        let plan = plan_for(FixAction::InstallCommandLineTools, None, &Machine::default()).unwrap();
        assert_eq!(plan.shown(), "/usr/bin/xcode-select --install");
    }

    #[test]
    fn homebrew_and_uv_can_install_python_only_when_they_are_here() {
        let both = Machine { brew: Some(PathBuf::from("/opt/homebrew/bin/brew")), ..machine(&[], Some("/Users/me/.local/bin/uv")) };
        assert_eq!(plan_for(FixAction::BrewInstallPython, None, &both).unwrap().shown(), "/opt/homebrew/bin/brew install python");
        assert_eq!(plan_for(FixAction::UvInstallPython, None, &both).unwrap().shown(), "/Users/me/.local/bin/uv python install");
        for action in [FixAction::BrewInstallPython, FixAction::UvInstallPython] {
            assert!(plan_for(action, None, &Machine::default()).is_err());
        }
    }

    #[test]
    fn a_plan_reports_its_lines_and_still_returns_the_output() {
        let dir = tempfile::tempdir().unwrap();
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let writer = seen.clone();
        let plan = Plan { steps: vec![step(Path::new("/bin/echo"), &["first"], dir.path()), step(Path::new("/bin/echo"), &["second"], dir.path())] };
        let result = run_plan(&plan, std::sync::Arc::new(move |line: &str| writer.lock().unwrap().push(line.to_string())));
        assert!(result.ok && result.output.contains("second"));
        assert_eq!(*seen.lock().unwrap(), ["first", "second"]);
    }

    #[test]
    fn a_venv_is_made_with_the_newest_python() {
        let dir = tempfile::tempdir().unwrap();
        let both = machine(&["/opt/homebrew/bin/python3.13", "/usr/bin/python3"], None);
        let plan = plan_for(FixAction::MakeVenv, Some(dir.path()), &both).unwrap();
        assert_eq!(plan.shown(), "/opt/homebrew/bin/python3.13 -m venv .venv");
        assert!(plan_for(FixAction::MakeVenv, Some(dir.path()), &machine(&[], None)).is_err());
        assert!(plan_for(FixAction::MakeVenv, None, &both).is_err());
    }

    #[test]
    fn a_failed_command_is_reported_not_raised_and_stops_the_plan() {
        let dir = tempfile::tempdir().unwrap();
        let missing = step(Path::new("/no/such/program"), &[], dir.path());
        let after = step(Path::new("/bin/echo"), &["never"], dir.path());
        let result = run_plan(&Plan { steps: vec![missing, after] }, std::sync::Arc::new(|_: &str| {}));
        assert!(!result.ok);
        assert!(result.output.contains("could not start"));
        assert!(!result.output.contains("never"));
    }

    #[test]
    fn the_ui_names_actions_in_camel_case() {
        let action: FixAction = serde_json::from_str("\"installBasedpyrightTools\"").unwrap();
        assert_eq!(action, FixAction::InstallBasedpyrightTools);
        let action: FixAction = serde_json::from_str("\"installCommandLineTools\"").unwrap();
        assert_eq!(action, FixAction::InstallCommandLineTools);
        assert!(serde_json::from_str::<FixAction>("\"rm -rf\"").is_err());
    }

    #[test]
    fn debugpy_goes_into_huginns_folder_never_the_project() {
        let dir = project_with_venv();
        // A stand-in Python that says it is 3.12 and has pip.
        let python = dir.path().join(".venv/bin/python");
        fs::write(&python, "#!/bin/sh\necho 3.12\n").unwrap();
        fs::set_permissions(&python, fs::Permissions::from_mode(0o755)).unwrap();
        let shown = plan_for(FixAction::InstallDebugpy, Some(dir.path()), &machine(&[], None)).unwrap().shown();
        assert!(shown.starts_with(".venv/bin/python -m pip install --upgrade --target "), "{shown}");
        assert!(shown.ends_with("Huginn/debugpy/3.12\" debugpy"), "{shown}");
    }
}
