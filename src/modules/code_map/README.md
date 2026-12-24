# code_map

How the project's Python code connects, for the **Map** page: every function as a box, grouped
by file, with lines for what it calls, which data files it reads or writes, and which tests
check it. For the picked function it also gives the Mentor's plain-language note per line,
the lines that came from accepted suggestions, and where its tests fail.

## Why it exists

A learner writes code a function at a time and easily loses the picture of the whole. The
Map shows that picture from the real code, so they can see what their function is for, what
depends on it, and which test checks it, without reading every file.

## How the map is made

- **Reading the code** (Rust half, `src-tauri/src/code_map.rs`): runs
  `src-tauri/src/code_map/analyze.py` with the project's own Python (found by `checks`, the
  same one pytest uses) as `python -I -c <script> <root>`. The script only *parses* the files
  with Python's `ast`; it never imports or runs the person's code. It skips hidden folders,
  environments (any folder with `pyvenv.cfg`), `__pycache__`, `build`, `dist`, at most 300 files.
- **Calls** are matched by name: an imported name, then a function in the same file, then the
  one function with that name anywhere. `self.x()` and `Library.open()` find the method;
  `library.add_book()` on an object counts when the function made it (`library = Library(...)`),
  or else when exactly one class of the project has an `add_book` (list and dict method names such as `append` never match). A call through a
  variable holding a function is not seen.
- **Test files** add only their `test…` functions; helpers and fixtures there are left out, and
  a test's temporary files are not counted as the program's data.
- **Data files** are string literals that look like file names (`"habits.json"`), used directly,
  through a module constant, or as a default argument. "reads" / "writes" comes from `open()`
  modes and calls such as `json.load` / `json.dump`.
- **Tests** are `test…` functions in pytest files; the functions they call are what they check.
  Pass and fail come from the last pytest run (`checks` module), matched by file and name.
- **Concepts** are spotted from the syntax (loops, dicts, `with open`, try/except and the errors
  it catches, f-strings, standard modules such as `json` or `datetime`).
- **Line notes** come from the Mentor model (`lineNotesPrompt` in `prompts`), only for the
  function being looked at, after a short pause on it, one question at a time. They are cached
  in localStorage by the function's exact text, so an unchanged function is never asked twice.
- **"Suggested"** lines: ghost_text reports each accepted "Full line" suggestion (App.tsx
  passes it to `rememberSuggestion`); a function line with the same text counts as suggested.

## Public interface

From `src/modules/code_map` (index.ts):

| Name | What it does |
| --- | --- |
| `useCodeMap(root, active)` | Hook: `{ map, loading, note }`, read again each time `active` turns true. |
| `useLineNotes(ask, fn, failures, enabled, askFirst)` | Hook: the Mentor's notes for `fn` (`NotesState`) and `retry()`. `ask` sends messages to the model. With `askFirst` (a cloud model) nothing is sent until `retry()` is called from a button. |
| `columnsOf`, `edgesOf`, `relatedTo`, `dataId`, `orderFiles` | The diagram: columns left to right (callers first, tests last) and its lines. |
| `callersOf`, `calleesOf`, `testsOf`, `firstPick` | Facts about one function, and which one to show first (one with a failing test). |
| `statusOf`, `testDot`, `resultOf`, `failingTestIds`, `failuresIn`, `placeOf` | Test results on the map: dots, "1 of 3 fails", and the lines where a test broke. |
| `rememberSuggestion`, `suggestedLinesOf`, `authorshipOf` | Accepted suggestions per project and file, and "you 80% · suggested 20%". |
| `parseLineNotes`, `cachedNotes`, `cacheNotes`, `notesKey` | Reading and caching the Mentor's notes. |
| `CodeMap`, `MapFunction`, `MapFile`, `DataUse` | The map's shape (types.ts). |

## The two halves

| Command | Input | Output |
| --- | --- | --- |
| `code_map_build` | `{ root }` | `{ map: CodeMap \| null, note: string \| null }` |

Runs on a background thread, at most 30 seconds, and never rejects for code problems: a file
that does not parse is listed with its `error`, and a missing Python becomes `note`. The JSON
shape is written three times, kept equal: `analyze.py`, the structs in `code_map.rs`, `types.ts`.

## Depends on

- `checks` (Rust half: `find_python`, `run_with_limit`; UI half: the `TestRun` type).
- `prompts` (`lineNotesPrompt`).
- Nothing else: the model call is passed in to `useLineNotes`.

## Data it owns

In the app's localStorage, never in the project folder:
- `huginn.lineNotes.v1`: the last 300 functions' notes, keyed by function version.
- `huginn.suggestedLines.v1`: accepted suggestion lines, per project and file (400 per file).

## Example

```ts
import { columnsOf, edgesOf, statusOf, useCodeMap } from "../../modules/code_map";

const { map } = useCodeMap(project.root, active);
if (map) {
  const columns = columnsOf(map); // [main.py] [habits.py] [storage.py + data] [tests]
  const lines = edgesOf(map);
  const status = statusOf(map, map.functions[0], checks.tests); // { dot: "bad", label: "1 of 3 fails" }
}
```

## Tests

`graph.test.ts`, `testStatus.test.ts`, `suggestions.test.ts`, `lineNotes.test.ts` (fixtures in
`fixtures.test-helpers.ts`, the design's habit tracker), and the Rust tests in `code_map.rs`,
which run the real analyzer on a sample project when python3 is available.
