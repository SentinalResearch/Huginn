//! `checks` module, Rust half: turns Ruff's JSON report (`ruff check --output-format json`)
//! into the problems the Terminal panel's Problems tab lists.
//!
//! Pure parsing, no process calls, so it is tested directly. Used only by `checks.rs`.

use serde::Serialize;
use serde_json::Value;
use std::path::Path;

/// One problem, as the UI receives it (matches `Problem` in src/modules/checks/types.ts).
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Problem {
    /// File relative to the project, e.g. "habits.py".
    pub file: String,
    /// 1-based line number.
    pub line: u32,
    /// 1-based column where the problem starts (0 when Ruff did not say).
    pub column: u32,
    /// Where it ends (1-based line, and column just after the last character), for the
    /// editor's squiggle. Same as the start when Ruff did not say.
    pub end_line: u32,
    pub end_column: u32,
    /// Ruff's rule code, such as "F401"; `None` for a syntax error.
    pub code: Option<String>,
    pub message: String,
    /// Which tool found it and how serious, e.g. "Ruff · hint".
    pub source: String,
    /// "error", "warning" or "hint".
    pub severity: &'static str,
}

/// Parses Ruff's JSON output. Paths are made relative to `root` when they are inside it.
///
/// Errors: the text is not the JSON list Ruff prints.
pub fn parse_ruff(json: &str, root: &Path) -> Result<Vec<Problem>, String> {
    let report: Value = serde_json::from_str(json).map_err(|e| format!("Could not read Ruff's report: {e}"))?;
    let items = report.as_array().ok_or("Ruff's report is not a list")?;
    Ok(items.iter().map(|item| problem_from(item, root)).collect())
}

/// Builds one problem from one entry of Ruff's report. Missing fields become empty values
/// rather than errors, so one odd entry never hides all the others.
fn problem_from(item: &Value, root: &Path) -> Problem {
    let filename = item["filename"].as_str().unwrap_or_default();
    let file = Path::new(filename).strip_prefix(root).map(|p| p.to_string_lossy().into_owned()).unwrap_or_else(|_| filename.to_string());
    let severity = severity_of(item["code"].as_str());
    let number = |value: &Value| value.as_u64().unwrap_or(0) as u32;
    let (line, column) = (number(&item["location"]["row"]), number(&item["location"]["column"]));
    // A missing end falls back to the start, so the squiggle still lands on the right line.
    let end_line = item["end_location"]["row"].as_u64().map_or(line, |row| row as u32);
    let end_column = item["end_location"]["column"].as_u64().map_or(column, |col| col as u32);
    Problem {
        file,
        line,
        column,
        end_line,
        end_column,
        code: item["code"].as_str().map(str::to_string),
        message: item["message"].as_str().unwrap_or_default().to_string(),
        source: format!("Ruff · {severity}"),
        severity,
    }
}

/// How serious a Ruff finding is. Ruff itself has no levels, so we pick them:
/// - no code: a syntax error, the file cannot run at all -> "error";
/// - `F...` (Pyflakes): likely bugs, such as an undefined name or an unused import -> "warning";
/// - everything else is style -> "hint".
fn severity_of(code: Option<&str>) -> &'static str {
    match code {
        None => "error",
        Some(code) if code.starts_with('F') => "warning",
        Some(_) => "hint",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_ruff_findings() {
        let json = r#"[
          {"code":"F821","message":"Undefined name `habit`","filename":"/p/habits.py","location":{"row":16,"column":5},"end_location":{"row":16,"column":10}},
          {"code":"E741","message":"Ambiguous variable name: `l`","filename":"/p/sub/x.py","location":{"row":2,"column":1}},
          {"code":null,"message":"SyntaxError: Expected ':'","filename":"/p/main.py","location":{"row":1,"column":9}}
        ]"#;
        let problems = parse_ruff(json, Path::new("/p")).unwrap();
        assert_eq!(problems.len(), 3);
        assert_eq!(
            problems[0],
            Problem {
                file: "habits.py".into(),
                line: 16,
                column: 5,
                end_line: 16,
                end_column: 10,
                code: Some("F821".into()),
                message: "Undefined name `habit`".into(),
                source: "Ruff · warning".into(),
                severity: "warning"
            }
        );
        // No end location: the end is the start.
        assert_eq!((problems[1].end_line, problems[1].end_column), (2, 1));
        assert_eq!(problems[2].code, None);
        assert_eq!(problems[1].file, "sub/x.py");
        assert_eq!(problems[1].severity, "hint");
        assert_eq!(problems[2].severity, "error");
    }

    #[test]
    fn an_empty_report_has_no_problems() {
        assert!(parse_ruff("[]", Path::new("/p")).unwrap().is_empty());
    }

    #[test]
    fn other_text_is_an_error() {
        assert!(parse_ruff("error: unknown flag", Path::new("/p")).is_err());
    }
}
