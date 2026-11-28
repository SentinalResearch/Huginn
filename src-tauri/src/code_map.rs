//! `code_map` module, Rust half: reads the project's Python code and says how it connects, for
//! the Map page (which functions exist, what each one calls, which data files it reads or
//! writes, and which tests call it).
//!
//! The reading itself is done by `code_map/analyze.py`, run with the project's own Python
//! (found by the `checks` module, so the map and the tests agree on the Python). That script
//! only parses the files with Python's `ast` module; it never imports or runs the person's code.
//! This file runs it with a time limit and turns its JSON into typed data for the UI.
//!
//! Full module docs (both halves): src/modules/code_map/README.md. The UI's copy of these
//! types is src/modules/code_map/types.ts; change both together.

use crate::checks::{find_python, run_with_limit};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::time::Duration;

/// The analyzer script, built into the app so there is nothing extra to install.
const ANALYZER: &str = include_str!("code_map/analyze.py");

/// Longest the analyzer may take. Parsing a learner project takes well under a second; this
/// only guards against a folder far bigger than a project (the analyzer also caps the files).
const MAP_TIME_LIMIT: Duration = Duration::from_secs(30);

/// One Python file of the project.
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MapFile {
    /// Path relative to the project, with "/" separators, e.g. "tests/test_habits.py".
    pub path: String,
    /// True for pytest files (test_*.py or *_test.py).
    pub is_test: bool,
    /// Why the file could not be read, e.g. "SyntaxError: invalid syntax · line 3", or `None`.
    pub error: Option<String>,
}

/// A data file a function names, and what it does with it.
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DataUse {
    /// The file name as written in the code, e.g. "habits.json".
    pub file: String,
    /// "reads", "writes", "reads and writes", or "uses" (named, but how is unclear).
    pub mode: String,
}

/// One function or method.
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MapFunction {
    /// "file::qualname", e.g. "habits.py::add_checkin" or "shop.py::Cart.add". Unique.
    pub id: String,
    pub file: String,
    pub name: String,
    /// "Class.method" for methods, the plain name otherwise.
    pub qualname: String,
    pub class_name: Option<String>,
    /// Short form for the box, e.g. "add_checkin(name)".
    pub signature: String,
    /// First and last line (1-based, inclusive) of the `def`.
    pub line: u32,
    pub end_line: u32,
    /// First line of the docstring, or "".
    pub doc: String,
    /// True for pytest test functions (named test… in a test file).
    pub is_test: bool,
    /// Ids of the project functions it calls, in the order first seen.
    pub calls: Vec<String>,
    pub data: Vec<DataUse>,
    /// Short labels of the ideas it uses, e.g. "dicts", "with open", "KeyError".
    pub concepts: Vec<String>,
    /// Its text, from the `def` line (cut after 300 lines).
    pub source: String,
}

/// The whole map, as the analyzer printed it.
#[derive(Debug, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct CodeMap {
    pub files: Vec<MapFile>,
    pub functions: Vec<MapFunction>,
    /// Every data file any function names, sorted.
    pub data_files: Vec<String>,
    /// How many .py files were left out because the folder had too many.
    pub skipped: u32,
}

/// What `code_map_build` answers: the map, or a note saying why there is none.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodeMapReport {
    pub map: Option<CodeMap>,
    /// Something to tell the person (no Python found, the analyzer failed), or `None`.
    pub note: Option<String>,
}

/// Reads the Python project at `root` and describes how its code connects.
///
/// Side effects: runs the project's Python on the analyzer for at most 30 seconds. It reads the
/// project's .py files and writes nothing. Never fails: problems become `note`.
/// Runs on a background thread (`async`), so the window stays responsive.
#[tauri::command(async)]
pub fn code_map_build(root: String) -> CodeMapReport {
    let root = Path::new(&root);
    let python = find_python(root);
    let root_text = root.to_string_lossy();
    // -I: isolated mode, so nothing from the project folder can be imported in place of the
    // standard library. The script is passed with -c so no temporary file is needed.
    let args = ["-I", "-c", ANALYZER, root_text.as_ref()];
    match run_with_limit(&python.path, &args, root, MAP_TIME_LIMIT) {
        Ok(output) if output.timed_out => note("Reading the code took too long and was stopped.".to_string()),
        Ok(output) => report_from(&output.stdout, &output.stderr),
        Err(_) => note(format!("Python wasn't found at {}. Set up the project's environment first.", python.path.display())),
    }
}

/// Turns the analyzer's printed output into a report. Split out so it can be tested alone.
fn report_from(stdout: &str, stderr: &str) -> CodeMapReport {
    if let Ok(map) = serde_json::from_str::<CodeMap>(stdout.trim()) {
        return CodeMapReport { map: Some(map), note: None };
    }
    // The analyzer prints {"error": "..."} when it fails in a way it understood.
    let error = serde_json::from_str::<serde_json::Value>(stdout.trim()).ok().and_then(|value| value["error"].as_str().map(str::to_string));
    let reason = error.unwrap_or_else(|| last_line(stderr));
    note(format!("The code could not be read: {reason}"))
}

/// A report with only a note.
fn note(text: String) -> CodeMapReport {
    CodeMapReport { map: None, note: Some(text) }
}

/// The last non-empty line of some output (for an old Python, "SyntaxError: …" says enough).
fn last_line(text: &str) -> String {
    text.lines().rev().map(str::trim).find(|line| !line.is_empty()).unwrap_or("no output").to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Writes a small habit tracker (the design's example project) into a temporary folder.
    fn sample_project() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        let write = |path: &str, text: &str| {
            let full = dir.path().join(path);
            std::fs::create_dir_all(full.parent().unwrap()).unwrap();
            std::fs::write(full, text).unwrap();
        };
        write("habits.py", "import json\nfrom storage import save\nHABITS_FILE = \"habits.json\"\n\ndef load_habits():\n    \"\"\"Reads every habit.\"\"\"\n    with open(HABITS_FILE) as f:\n        return json.load(f)\n\ndef add_habit(name):\n    habits = load_habits()\n    habits[name] = []\n    save(habits)\n");
        write("storage.py", "import json\n\ndef save(data, path=\"habits.json\"):\n    with open(path, \"w\") as f:\n        json.dump(data, f)\n");
        write("tests/test_habits.py", "from habits import add_habit\n\ndef test_add_habit():\n    add_habit(\"read\")\n");
        write("broken.py", "def oops(:\n");
        // An environment folder: never part of the map.
        write(".venv/lib/x.py", "def not_mine():\n    pass\n");
        dir
    }

    #[test]
    fn maps_calls_data_and_tests_when_python_is_available() {
        let dir = sample_project();
        let report = code_map_build(dir.path().to_string_lossy().into_owned());
        // Runs fully only where python3 exists (the developer's Mac); otherwise it checks the note.
        let Some(map) = report.map else {
            assert!(report.note.is_some());
            return;
        };
        let find = |id: &str| map.functions.iter().find(|f| f.id == id).unwrap_or_else(|| panic!("{id} missing"));
        assert_eq!(find("habits.py::add_habit").calls, vec!["habits.py::load_habits", "storage.py::save"]);
        assert_eq!(find("habits.py::load_habits").data, vec![DataUse { file: "habits.json".into(), mode: "reads".into() }]);
        assert_eq!(find("storage.py::save").data[0].mode, "writes");
        assert_eq!(find("habits.py::load_habits").doc, "Reads every habit.");
        let test = find("tests/test_habits.py::test_add_habit");
        assert!(test.is_test);
        assert_eq!(test.calls, vec!["habits.py::add_habit"]);
        assert!(map.files.iter().any(|f| f.path == "broken.py" && f.error.as_deref().unwrap_or("").starts_with("SyntaxError")));
        assert!(!map.files.iter().any(|f| f.path.contains(".venv")));
        assert_eq!(map.data_files, vec!["habits.json"]);
    }

    #[test]
    fn finds_method_calls_and_leaves_out_test_helpers() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("shelf.py"), "class Shelf:\n    def __init__(self):\n        self.books = []\n    def shelve(self, title):\n        self.books.append(title)\n\nclass Box:\n    def shelve(self, title):\n        pass\n").unwrap();
        std::fs::write(dir.path().join("main.py"), "from shelf import Shelf\n\ndef run():\n    shelf = Shelf()\n    shelf.shelve(\"Dune\")\n").unwrap();
        std::fs::create_dir(dir.path().join("tests")).unwrap();
        std::fs::write(dir.path().join("tests/test_shelf.py"), "from shelf import Shelf\n\ndef make():\n    return Shelf()\n\ndef test_add():\n    make().shelve(\"Emma\")\n").unwrap();
        let Some(map) = code_map_build(dir.path().to_string_lossy().into_owned()).map else { return };
        let run = map.functions.iter().find(|f| f.id == "main.py::run").unwrap();
        // Shelf() runs __init__. Two classes have shelve(), but `shelf` was made by Shelf(), so it is Shelf's.
        assert_eq!(run.calls, vec!["shelf.py::Shelf.__init__", "shelf.py::Shelf.shelve"]);
        assert!(!map.functions.iter().any(|f| f.name == "make"));
    }

    #[test]
    fn an_analyzer_error_becomes_a_note() {
        let report = report_from("{\"error\": \"ValueError: bad\"}", "");
        assert_eq!(report.note.as_deref(), Some("The code could not be read: ValueError: bad"));
    }

    #[test]
    fn garbage_output_uses_the_last_error_line() {
        let report = report_from("", "Traceback\nSyntaxError: invalid syntax\n");
        assert_eq!(report.note.as_deref(), Some("The code could not be read: SyntaxError: invalid syntax"));
    }
}
