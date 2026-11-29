//! `checks` module, Rust half: formats Python code with Ruff (`ruff format`), for the editor's
//! Format Document (⇧⌥F) and format on save.
//!
//! The text comes from the editor, not from disk, so unsaved edits are formatted too and the
//! file is never written here: Ruff reads the text on standard input and prints the formatted
//! text. `--stdin-filename` tells Ruff which file it is, so the project's own settings
//! (`[tool.ruff]` in pyproject.toml, `ruff.toml`) apply. Ruff is found as for `ruff check`
//! (tools.rs). Called from the UI's src/modules/checks/api.ts (`formatCode`).

use super::process::run_with_input;
use super::tools::{find_python, find_ruff};
use serde::Serialize;
use std::path::Path;
use std::time::Duration;

/// Longest a format may take. Ruff formats a file in milliseconds; this only guards a stuck process.
const FORMAT_TIME_LIMIT: Duration = Duration::from_secs(10);

/// What a format answered.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FormatResult {
    /// The formatted text, or `None` when it could not be formatted; `note` says why.
    pub text: Option<String>,
    /// Why not (Ruff missing, a syntax error in the code), or `None`.
    pub note: Option<String>,
}

/// Formats `text`, the contents of the file at `path` in the project at `root`.
///
/// Never fails: a missing Ruff or code that does not parse gives `text: None` and a `note`.
/// Side effects: runs Ruff. Reads the project's Ruff settings; writes nothing.
#[tauri::command(async)]
pub fn checks_format(root: String, path: String, text: String) -> FormatResult {
    let root = Path::new(&root);
    let python = find_python(root);
    let Some(ruff) = find_ruff(root, &python) else {
        return not_formatted("Ruff isn't installed, so code can't be formatted. Install it in the project, for example: .venv/bin/pip install ruff".to_string());
    };
    // "-" means "read the code from standard input".
    let args = ["format", "--stdin-filename", path.as_str(), "-"];
    match run_with_input(&ruff, &args, root, FORMAT_TIME_LIMIT, &text) {
        Ok(output) if output.timed_out => not_formatted("Ruff took too long to format and was stopped.".to_string()),
        Ok(output) if output.exit_code == Some(0) => FormatResult { text: Some(output.stdout), note: None },
        Ok(output) => not_formatted(reason_from(&output.stderr)),
        Err(error) => not_formatted(format!("Ruff could not start: {error}")),
    }
}

/// A result with no text and a note.
fn not_formatted(note: String) -> FormatResult {
    FormatResult { text: None, note: Some(note) }
}

/// Ruff's error ("error: Failed to parse /p/a.py:1:5: Expected an identifier") in plain words.
fn reason_from(stderr: &str) -> String {
    let line = stderr.lines().map(str::trim).find(|line| !line.is_empty()).unwrap_or("Ruff could not format this file.");
    let detail = line.strip_prefix("error: ").unwrap_or(line);
    if detail.starts_with("Failed to parse") {
        return format!("Not formatted: the code has a syntax error ({}).", detail.rsplit(": ").next().unwrap_or(detail));
    }
    format!("Not formatted: {detail}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_syntax_error_is_explained() {
        let note = reason_from("error: Failed to parse /p/a.py:1:5: Expected an identifier\n");
        assert_eq!(note, "Not formatted: the code has a syntax error (Expected an identifier).");
    }

    #[test]
    fn other_errors_are_passed_on() {
        assert_eq!(reason_from("error: something else\n"), "Not formatted: something else");
    }

    /// Formats with a real Ruff. Run with: RUFF_DIR=/folder/with/ruff cargo test format -- --ignored
    #[test]
    #[ignore = "needs Ruff; set RUFF_DIR to a folder holding a project .venv with Ruff"]
    fn a_real_ruff_formats_text() {
        let root = std::env::var("RUFF_DIR").expect("set RUFF_DIR");
        let result = checks_format(root.clone(), format!("{root}/a.py"), "x  =  1\n".to_string());
        assert_eq!(result.text.as_deref(), Some("x = 1\n"));
        let broken = checks_format(root.clone(), format!("{root}/a.py"), "def (:\n".to_string());
        assert!(broken.note.unwrap().contains("syntax error"));
    }
}
