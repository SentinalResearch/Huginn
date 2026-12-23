# checks

Runs the project's tests (pytest) and linter (Ruff), and keeps the latest results for every
screen that shows them: the header's tests count, the Terminal panel's Tests and Problems tabs,
the Mentor, and the Project and Close pages.

## Why it exists

Tests are how a learner finds out whether their code does what they meant. Showing each test
as a plain row ("✕ test_checkin_new_habit  KeyError: 'read' · line 6") is easier to learn from
than a wall of pytest output, and it gives the Mentor something precise to talk about.

## What it runs

- **Python**: `<root>/.learneditor.json` `{ "python": "/abs/path" }` (written by project
  setup), else `<root>/.venv/bin/python`, else `python3`.
- **Tests**: `<python> -m pytest -q --junitxml=<temp file> -o junit_family=xunit1` in the project
  folder, stopped after 2 minutes. The JUnit XML report is read, not the printed output, because
  it is a stable format. Tests run **only when asked** (Run tests, ⌘U): running them runs the
  person's code.
- **Problems**: `ruff check --output-format json --exit-zero --no-cache .`, with Ruff from
  `<root>/.venv/bin/ruff`, then next to the chosen Python, then the search path, and last the
  Ruff bundled inside Huginn.app (a Tauri sidecar: `bundle.externalBin` in tauri.conf.json,
  fetched by `npm run fetch-ruff`; see docs/RELEASING.md). So Problems and formatting work on
  a fresh Mac. A project that pins its own Ruff in `.venv` still gets its own version. Run when a
  project opens and after each test run.

This module never installs anything (the Setup check's Fix buttons do, on a click). When pytest or Ruff is missing, `note` / `problemsNote` say what to
run, for example "pytest isn't installed in .venv. Run: .venv/bin/pip install pytest".

## Public interface

From `src/modules/checks` (index.ts):

| Name | What it does |
| --- | --- |
| `useChecks(root)` | Hook, used once in App.tsx: `ChecksState` for the open project. |
| `ChecksState` | `{ tests, problems, running, runTests(), refreshProblems(), note?, problemsNote?, environment? }`. |
| `TestRun`, `TestResult`, `Problem` | The result shapes (see `types.ts`). `TestRun.output` holds the failing tracebacks for the Mentor. A `Problem` also carries `column`, `endLine`, `endColumn` and Ruff's `code` (F401…), for the editor's squiggles. |
| `useRuffMarkers(root, problems)` | Draws the problems as squiggles in every open file of the project (Monaco markers, owner `ruff`), and in files opened later. Red for errors (syntax), amber for warnings (`F` rules: likely bugs), a quiet blue line for style. The Code screen calls it and re-checks after every save. |
| `formatWithRuff(root, path, text)` | Formats a file's text with `ruff format` (project settings apply). Resolves to `{ text, note }`: the same text and a note when Ruff is missing or the code has a syntax error. Never writes the file. |
| `useRuffFormatting(root, onNote)` | Makes Ruff Monaco's Python formatter, so Monaco's Format Document (⇧⌥F, right-click menu) uses it. |
| `isFormattable(path)` | True for `.py` and `.pyi`. |
| `problemMarks(problems, relativeFile)` | Pure: one file's problems as squiggle ranges and severities (problemMarks.ts). |

`tests` is `null` before any run and when pytest could not run at all; a run that found no
tests is an empty `TestRun` with a `note`. A skipped test is `passed: true` with the message
`"skipped"`.

## The two halves

- **Rust** (`src-tauri/src/checks.rs`, with `checks/tools.rs` to find programs,
  `checks/process.rs` to run them with a time limit (and, for formatting, feed them text),
  `checks/format.rs` for `ruff format`, `checks/junit.rs` and `checks/ruff.rs` to
  read their reports).
- **UI** (this folder): `api.ts` wraps the commands, `results.ts` shapes the reports,
  `useChecks.ts` holds the state, `problemMarks.ts` and `ruffMarkers.ts` (the only Monaco code
  here) turn problems into squiggles.

| Command | Input | Output |
| --- | --- | --- |
| `checks_environment` | `{ root }` | `{ python, label }`, e.g. `{ python: ".../.venv/bin/python", label: ".venv" }` |
| `checks_run_tests` | `{ root }` | `{ ran, tests: TestResult[], note, output }` |
| `checks_format` | `{ root, path, text }` | `{ text, note }`: `ruff format --stdin-filename <path> -`, text in and out; `text` null with a `note` when it can't |
| `checks_problems` | `{ root }` | `{ problems: Problem[], note }`; each problem is `{ file, line, column, endLine, endColumn, code, message, source, severity }` |

All three run on a background thread and never reject for tool problems; they report them in
`note`.

## Depends on

Tauri commands, React. Rust: `quick-xml` (JUnit report), `serde_json` (Ruff report).

## Data it owns

The latest results, in memory. pytest's report goes to a temporary file that is deleted right
after reading. Ruff runs with `--no-cache`, so the project folder is not written to.

## Example

```tsx
import { useChecks } from "../checks";

const checks = useChecks("/Users/me/habits");
await checks.runTests();
checks.tests?.failed; // 1
checks.tests?.tests[4].message; // "KeyError: 'read' · line 6"
```

## Tests

`results.test.ts` (UI) and the `tests` blocks in `checks.rs` and `checks/*.rs` (Rust), including
one real pytest run when pytest is installed.
