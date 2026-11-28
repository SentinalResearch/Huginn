//! `checks` module, Rust half: reads the JUnit XML report pytest writes (`--junitxml`).
//!
//! Why XML and not pytest's printed output: the printed output changes with pytest versions
//! and plugins, while the JUnit report is a stable, documented format. pytest is run with
//! `junit_family=xunit1` so every test case carries its `file` and `line`.
//! All quick-xml calls are in this one file. Used only by `checks.rs`.

use quick_xml::events::{BytesStart, Event};
use quick_xml::{Reader, XmlVersion};

/// How one test ended.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Outcome {
    Passed,
    Failed,
    Skipped,
}

/// One `<testcase>` from the report.
#[derive(Debug, Clone, PartialEq)]
pub struct JunitCase {
    /// Test function name, e.g. "test_add_habit" (or "test_add[3]" for a parametrized test).
    pub name: String,
    /// File relative to the project, e.g. "tests/test_habits.py".
    pub file: String,
    pub seconds: f64,
    pub outcome: Outcome,
    /// The short reason pytest gives (`message` attribute), e.g. "KeyError: 'read'". "" if passed.
    pub message: String,
    /// The full failure text (the traceback). "" if passed.
    pub details: String,
}

/// Parses a pytest JUnit XML report into its test cases, in file order.
///
/// Errors: the text is not well-formed XML (for example the run was cut off while writing).
pub fn parse_junit(xml: &str) -> Result<Vec<JunitCase>, String> {
    let mut reader = Reader::from_str(xml);
    let mut cases = Vec::new();
    let mut current: Option<JunitCase> = None;
    // True between <failure> and </failure> (or <error>), where the traceback text is.
    let mut in_failure = false;

    loop {
        let event = reader.read_event().map_err(|e| format!("The test report is not valid XML: {e}"))?;
        match event {
            Event::Start(tag) if tag.name().as_ref() == "testcase" => current = Some(case_from(&tag)),
            Event::Empty(tag) if tag.name().as_ref() == "testcase" => cases.push(case_from(&tag)),
            Event::End(tag) if tag.name().as_ref() == "testcase" => cases.extend(current.take()),
            Event::Start(tag) => {
                if let Some(case) = current.as_mut() {
                    in_failure = mark_outcome(case, &tag);
                }
            }
            // A self-closed <failure/> has no traceback to collect.
            Event::Empty(tag) => {
                if let Some(case) = current.as_mut() {
                    mark_outcome(case, &tag);
                }
            }
            Event::End(_) => in_failure = false,
            Event::Text(text) if in_failure => push_details(&mut current, &text.xml10_content()),
            Event::CData(text) if in_failure => push_details(&mut current, &text.xml10_content()),
            // An entity like &lt; arrives as its own event; turn it back into its character.
            Event::GeneralRef(entity) if in_failure => {
                let written = format!("&{};", entity.xml10_content());
                let resolved = quick_xml::escape::unescape(&written).map(|c| c.into_owned()).unwrap_or(written);
                push_details(&mut current, &resolved);
            }
            Event::Eof => break,
            _ => {}
        }
    }
    Ok(cases)
}

/// Builds a passing case from a `<testcase>` tag's attributes; a child tag may fail it later.
fn case_from(tag: &BytesStart) -> JunitCase {
    let file = attribute(tag, "file").unwrap_or_else(|| file_from_classname(&attribute(tag, "classname").unwrap_or_default()));
    JunitCase {
        name: attribute(tag, "name").unwrap_or_default(),
        file,
        seconds: attribute(tag, "time").and_then(|t| t.parse().ok()).unwrap_or(0.0),
        outcome: Outcome::Passed,
        message: String::new(),
        details: String::new(),
    }
}

/// Applies a child tag (`<failure>`, `<error>`, `<skipped>`) to `case`.
/// Returns true when the tag holds a traceback we should collect.
fn mark_outcome(case: &mut JunitCase, tag: &BytesStart) -> bool {
    match tag.name().as_ref() {
        // pytest uses <error> for problems outside the test body (fixtures, imports).
        "failure" | "error" => {
            case.outcome = Outcome::Failed;
            case.message = attribute(tag, "message").unwrap_or_default();
            true
        }
        "skipped" => {
            case.outcome = Outcome::Skipped;
            case.message = attribute(tag, "message").unwrap_or_default();
            false
        }
        _ => false,
    }
}

/// Adds traceback text to the case being read, if any.
fn push_details(current: &mut Option<JunitCase>, text: &str) {
    if let Some(case) = current.as_mut() {
        case.details.push_str(text);
    }
}

/// Reads one attribute as text, with XML escapes like &quot; turned back into characters.
fn attribute(tag: &BytesStart, name: &str) -> Option<String> {
    let found = tag.attributes().flatten().find(|a| a.key.as_ref() == name)?;
    found.normalized_value(XmlVersion::Implicit1_0).ok().map(|value| value.into_owned())
}

/// Guesses the file from a dotted class name ("tests.test_habits" -> "tests/test_habits.py").
/// Only used when the report has no `file` attribute (an older pytest or other settings).
fn file_from_classname(classname: &str) -> String {
    // A test inside a class adds the class name ("tests.test_x.TestThing"); class names start
    // with a capital letter, module names by convention do not.
    let parts: Vec<&str> = classname.split('.').filter(|part| !part.is_empty()).take_while(|part| !part.starts_with(char::is_uppercase)).collect();
    if parts.is_empty() {
        return String::new();
    }
    format!("{}.py", parts.join("/"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A trimmed copy of what pytest 8 writes with `-o junit_family=xunit1`.
    const REPORT: &str = r#"<?xml version="1.0" encoding="utf-8"?>
<testsuites><testsuite name="pytest" errors="0" failures="1" skipped="1" tests="3" time="0.05">
<testcase classname="tests.test_habits" name="test_add_habit" file="tests/test_habits.py" line="3" time="0.010" />
<testcase classname="tests.test_habits" name="test_checkin_new_habit" file="tests/test_habits.py" line="8" time="0.002"><failure message="KeyError: 'read'">def test_checkin_new_habit():
&gt;       add_checkin("read")

tests/test_habits.py:10: KeyError</failure></testcase>
<testcase classname="tests.test_habits" name="test_later" file="tests/test_habits.py" line="12" time="0.000"><skipped type="pytest.skip" message="not yet">tests/test_habits.py:13: not yet</skipped></testcase>
</testsuite></testsuites>"#;

    #[test]
    fn reads_passed_failed_and_skipped_tests() {
        let cases = parse_junit(REPORT).unwrap();
        assert_eq!(cases.len(), 3);
        assert_eq!(cases[0].name, "test_add_habit");
        assert_eq!(cases[0].file, "tests/test_habits.py");
        assert_eq!(cases[0].outcome, Outcome::Passed);
        assert!((cases[0].seconds - 0.01).abs() < 1e-9);

        assert_eq!(cases[1].outcome, Outcome::Failed);
        assert_eq!(cases[1].message, "KeyError: 'read'");
        assert!(cases[1].details.contains(">       add_checkin(\"read\")"));
        assert!(cases[1].details.contains("tests/test_habits.py:10: KeyError"));

        assert_eq!(cases[2].outcome, Outcome::Skipped);
        assert_eq!(cases[2].details, "");
    }

    #[test]
    fn guesses_the_file_when_the_report_has_none() {
        assert_eq!(file_from_classname("tests.test_habits"), "tests/test_habits.py");
        assert_eq!(file_from_classname("tests.test_habits.TestCheckins"), "tests/test_habits.py");
        assert_eq!(file_from_classname(""), "");
    }

    #[test]
    fn broken_xml_is_an_error() {
        assert!(parse_junit("<testsuites><testcase name=\"a\"></testsuite>").is_err());
    }
}
