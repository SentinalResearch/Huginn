//! `checks` module, Rust half: runs the project's tests (pytest) and linter (Ruff) and reports
//! the results in plain words, for the Terminal panel's Tests and Problems tabs and the header.
//!
//! The person's own tools do the work: their Python (see `tools.rs` for how it is found), with
//! pytest and Ruff installed in it. This module never installs anything; when a tool is missing
//! it says what to run instead. Nothing here touches the network.
//!
//! Files: `tools.rs` finds the programs, `process.rs` runs them with a time limit, `junit.rs`
//! reads pytest's report, `ruff.rs` reads Ruff's, `format.rs` formats code with `ruff format`. Full module docs (both halves):
//! src/modules/checks/README.md.

pub mod format;
mod junit;
mod process;
mod ruff;
mod tools;

use junit::{JunitCase, Outcome};
// Shared with the `code_map` module, which runs the same Python to read the project's code.
pub use process::{run_with_limit, ProcessOutput};
// Shared with `setup_check`, which shows an install's output while it runs.
pub use process::{run_with_lines, LineListener};
pub use ruff::Problem;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::Duration;
// Shared with `code_map` too: the map must read the code with the Python the tests use.
pub use tools::{find_python, Python};
// Shared with `language_server`, which finds basedpyright the way Ruff is found.
pub use tools::find_project_tool;
// Shared with `setup_check`, which reports where Ruff was found (the bundled copy, or the person's own),
// looks for basedpyright without a project, and installs it into Huginn's tools environment.
pub use tools::{bundled_program, find_on_search_path, find_ruff, huginn_tools_dir};

/// Longest a test run may take before it is stopped. Learner projects finish in seconds;
/// two minutes means something waits or loops forever.
const TEST_TIME_LIMIT: Duration = Duration::from_secs(120);

/// Longest a Ruff check may take. Ruff is fast; this only guards against a stuck process.
const LINT_TIME_LIMIT: Duration = Duration::from_secs(30);

/// Most characters of failure text kept for the mentor. Small local models read a short
/// traceback well and a long one badly.
const MAX_OUTPUT_CHARS: usize = 4000;

/// Longest one-line failure reason shown in the Tests tab.
const MAX_REASON_CHARS: usize = 120;

/// The Python the checks use, for the Terminal panel's session label.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    /// Path of the interpreter, e.g. "/Users/me/habits/.venv/bin/python".
    pub python: String,
    /// Short name: ".venv", an environment folder name, or "python3".
    pub label: String,
}

/// One test, as the UI receives it (matches `TestResult` in src/modules/checks/types.ts).
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TestResult {
    pub name: String,
    pub file: String,
    pub passed: bool,
    pub seconds: f64,
    /// One line, e.g. "KeyError: 'read' · line 6"; "" when passed, "skipped" when skipped.
    pub message: String,
}

/// The result of one test run.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TestReport {
    /// False when pytest could not run at all (no Python, no pytest, stopped); `note` says why.
    pub ran: bool,
    pub tests: Vec<TestResult>,
    /// Something to tell the person, such as how to install pytest, or `None`.
    pub note: Option<String>,
    /// The failing tests' tracebacks, trimmed, for the mentor. "" when nothing failed.
    pub output: String,
}

/// The result of one problems check.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProblemReport {
    pub problems: Vec<Problem>,
    /// Something to tell the person, such as how to install Ruff, or `None`.
    pub note: Option<String>,
}

/// Says which Python the checks use for the project at `root`.
/// Side effects: reads `.learneditor.json` and looks for files. Never fails.
#[tauri::command(async)]
pub fn checks_environment(root: String) -> Environment {
    let python = find_python(Path::new(&root));
    Environment { python: python.path.to_string_lossy().into_owned(), label: python.label }
}

/// Runs `<python> -m pytest -q` in the project at `root` and reports each test.
///
/// Side effects: runs the person's tests (their code runs), for at most two minutes; writes a
/// report to a temporary file and deletes it. Never fails: problems become `note`.
/// Runs on a background thread (`async`), so the window stays responsive.
#[tauri::command(async)]
pub fn checks_run_tests(root: String) -> TestReport {
    let root = Path::new(&root);
    let python = find_python(root);
    let report_path = temp_report_path();
    let report_arg = format!("--junitxml={}", report_path.display());
    // xunit1 is the report style that names each test's file and line.
    let args = ["-m", "pytest", "-q", &report_arg, "-o", "junit_family=xunit1"];

    let output = match run_with_limit(&python.path, &args, root, TEST_TIME_LIMIT) {
        Ok(output) => output,
        Err(_) => return not_run(format!("Python wasn't found at {}. Set up the project's environment first.", python.path.display())),
    };
    let xml = std::fs::read_to_string(&report_path).ok();
    let _ = std::fs::remove_file(&report_path);
    report_from(&python, root, &output, xml.as_deref())
}

/// Runs `ruff check` on the project at `root` and lists what it found.
///
/// Side effects: runs Ruff (read-only: `--no-cache` keeps it from writing into the project).
/// Never fails: a missing Ruff gives an empty list and a `note`.
#[tauri::command(async)]
pub fn checks_problems(root: String) -> ProblemReport {
    let root = Path::new(&root);
    let python = find_python(root);
    let Some(ruff) = find_ruff(root, &python) else {
        return problem_note(format!("Ruff isn't installed, so problems aren't checked. Run: {}", install_hint(&python, root, "ruff")));
    };
    // --exit-zero: findings are not a failure of the run itself.
    let args = ["check", "--output-format", "json", "--exit-zero", "--no-cache", "."];
    let output = match run_with_limit(&ruff, &args, root, LINT_TIME_LIMIT) {
        Ok(output) if !output.timed_out => output,
        Ok(_) => return problem_note("Ruff took too long and was stopped.".to_string()),
        Err(error) => return problem_note(format!("Ruff could not start: {error}")),
    };
    match ruff::parse_ruff(&output.stdout, root) {
        Ok(problems) => ProblemReport { problems, note: None },
        Err(_) => problem_note(format!("Ruff could not check the project: {}", last_line(&output.stderr))),
    }
}

/// Turns a finished pytest run into a report. Split from the command so it can be tested
/// without running pytest.
fn report_from(python: &Python, root: &Path, output: &ProcessOutput, xml: Option<&str>) -> TestReport {
    if output.timed_out {
        return not_run("Tests ran longer than 2 minutes and were stopped. Look for a test that waits or loops forever.".to_string());
    }
    let Some(cases) = xml.and_then(|xml| junit::parse_junit(xml).ok()) else {
        // No report: pytest never got going. Say why in the most useful words we can.
        let printed = format!("{}\n{}", output.stdout, output.stderr);
        if printed.contains("No module named pytest") {
            return not_run(format!("pytest isn't installed in {}. Run: {}", python.label, install_hint(python, root, "pytest")));
        }
        return not_run(format!("pytest could not run: {}", last_line(&printed)));
    };
    // Exit code 5 is pytest's "no tests were collected".
    let note = if cases.is_empty() || output.exit_code == Some(5) {
        Some("No tests found yet. pytest runs files named test_*.py.".to_string())
    } else {
        None
    };
    TestReport { ran: true, output: failure_output(&cases), tests: cases.iter().map(result_from).collect(), note }
}

/// One junit case as the UI's `TestResult`.
fn result_from(case: &JunitCase) -> TestResult {
    let message = match case.outcome {
        Outcome::Passed => String::new(),
        Outcome::Skipped => "skipped".to_string(),
        Outcome::Failed => failure_message(case),
    };
    TestResult { name: case.name.clone(), file: case.file.clone(), passed: case.outcome != Outcome::Failed, seconds: case.seconds, message }
}

/// The one-line reason a test failed, with where: "KeyError: 'read' · line 6", or
/// "KeyError: 'read' · habits.py:16" when it broke in another file than the test's.
fn failure_message(case: &JunitCase) -> String {
    let mut reason = case.message.lines().next().unwrap_or_default().trim().to_string();
    // For import and fixture errors pytest's message is vague; the "E   ..." line says more.
    if reason.is_empty() || reason == "collection failure" {
        reason = last_error_line(&case.details).unwrap_or(reason);
    }
    let reason: String = reason.chars().take(MAX_REASON_CHARS).collect();
    match last_location(&case.details) {
        Some((file, line)) if file == case.file => format!("{reason} · line {line}"),
        Some((file, line)) => format!("{reason} · {file}:{line}"),
        None => reason,
    }
}

/// The last "E   SomeError: ..." line of a pytest traceback, without the "E".
fn last_error_line(details: &str) -> Option<String> {
    let line = details.lines().rev().find(|line| line.starts_with("E "))?;
    Some(line.trim_start_matches('E').trim().to_string())
}

/// The last "path.py:LINE: ..." line of a traceback: where the error actually happened.
fn last_location(details: &str) -> Option<(String, u32)> {
    details.lines().rev().find_map(location_in)
}

/// Reads "tests/test_x.py:10: KeyError" as ("tests/test_x.py", 10). Indented lines are code.
fn location_in(line: &str) -> Option<(String, u32)> {
    if line.starts_with(char::is_whitespace) {
        return None;
    }
    let (path, rest) = line.split_once(".py:")?;
    let (number, _) = rest.split_once(':')?;
    Some((format!("{path}.py"), number.parse().ok()?))
}

/// The failing tests' tracebacks, one after another, cut to `MAX_OUTPUT_CHARS`.
fn failure_output(cases: &[JunitCase]) -> String {
    let failed = cases.iter().filter(|case| case.outcome == Outcome::Failed);
    let text: Vec<String> = failed.map(|case| format!("{}::{}\n{}", case.file, case.name, case.details.trim())).collect();
    text.join("\n\n").chars().take(MAX_OUTPUT_CHARS).collect()
}

/// The command that installs `package` for this Python: the environment's own pip when there
/// is one ("`.venv/bin/pip install pytest`"), otherwise `python3 -m pip install pytest`.
fn install_hint(python: &Python, root: &Path, package: &str) -> String {
    let pip = python.path.with_file_name("pip");
    if pip.is_file() {
        return format!("{} install {package}", shown_path(&pip, root));
    }
    format!("{} -m pip install {package}", shown_path(&python.path, root))
}

/// A path relative to the project when it is inside it (shorter to read and to type).
fn shown_path(path: &Path, root: &Path) -> String {
    path.strip_prefix(root).unwrap_or(path).to_string_lossy().into_owned()
}

/// The last non-empty line of some output, usually the error that matters.
fn last_line(text: &str) -> String {
    text.lines().rev().map(str::trim).find(|line| !line.is_empty()).unwrap_or("no output").to_string()
}

/// A report for a run that could not happen.
fn not_run(note: String) -> TestReport {
    TestReport { ran: false, tests: Vec::new(), note: Some(note), output: String::new() }
}

/// A problems report with only a note.
fn problem_note(note: String) -> ProblemReport {
    ProblemReport { problems: Vec::new(), note: Some(note) }
}

/// A fresh temporary file name for pytest's report. Process id plus time keeps two runs apart.
fn temp_report_path() -> PathBuf {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    std::env::temp_dir().join(format!("learn-editor-junit-{}-{nanos}.xml", std::process::id()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn failed_case(message: &str, details: &str) -> JunitCase {
        JunitCase { name: "test_checkin".into(), file: "tests/test_habits.py".into(), seconds: 0.0, outcome: Outcome::Failed, message: message.into(), details: details.into() }
    }

    fn python_in(dir: &Path) -> Python {
        Python { path: dir.join(".venv/bin/python"), label: ".venv".into() }
    }

    #[test]
    fn a_failure_says_what_and_where() {
        let case = failed_case("KeyError: 'read'", "    habits[name]\nE   KeyError: 'read'\n\ntests/test_habits.py:6: KeyError");
        assert_eq!(failure_message(&case), "KeyError: 'read' · line 6");
    }

    #[test]
    fn a_failure_in_another_file_names_that_file() {
        let case = failed_case("KeyError: 'read'", "tests/test_habits.py:6: in test_checkin\nhabits.py:16: KeyError");
        assert_eq!(failure_message(&case), "KeyError: 'read' · habits.py:16");
    }

    #[test]
    fn a_collection_error_uses_the_error_line() {
        let case = failed_case("collection failure", "E   ModuleNotFoundError: No module named 'habits'");
        assert_eq!(failure_message(&case), "ModuleNotFoundError: No module named 'habits'");
    }

    #[test]
    fn missing_pytest_says_how_to_install_it() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join(".venv/bin")).unwrap();
        std::fs::write(dir.path().join(".venv/bin/pip"), "").unwrap();
        let output = ProcessOutput { exit_code: Some(1), stderr: "/x/python: No module named pytest".into(), ..Default::default() };
        let report = report_from(&python_in(dir.path()), dir.path(), &output, None);
        assert!(!report.ran);
        assert_eq!(report.note.as_deref(), Some("pytest isn't installed in .venv. Run: .venv/bin/pip install pytest"));
    }

    #[test]
    fn no_tests_is_a_calm_note() {
        let dir = tempfile::tempdir().unwrap();
        let output = ProcessOutput { exit_code: Some(5), ..Default::default() };
        let xml = r#"<testsuites><testsuite name="pytest" tests="0"></testsuite></testsuites>"#;
        let report = report_from(&python_in(dir.path()), dir.path(), &output, Some(xml));
        assert!(report.ran);
        assert!(report.tests.is_empty());
        assert!(report.note.unwrap().starts_with("No tests found"));
    }

    #[test]
    fn real_pytest_run_when_available() {
        // Runs only where python3 has pytest, like the developer's Mac; otherwise it checks the note.
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("test_sample.py"), "def test_ok():\n    assert 1 == 1\n\ndef test_bad():\n    d = {}\n    assert d['read']\n").unwrap();
        let report = checks_run_tests(dir.path().to_string_lossy().into_owned());
        if !report.ran {
            assert!(report.note.is_some());
            return;
        }
        assert_eq!(report.tests.len(), 2);
        assert!(report.tests[0].passed);
        assert!(!report.tests[1].passed);
        assert_eq!(report.tests[1].message, "KeyError: 'read' · line 6");
        assert!(report.output.contains("test_bad"));
    }
}
