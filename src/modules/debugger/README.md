# debugger

"Step through": runs a file one line at a time and shows what every variable holds.

## Why it exists

Beginners guess what their code does. Watching `count` go 0, 1, 2 as a loop runs, or seeing the
dict that lacks the key at the moment of a `KeyError`, replaces the guess. No breakpoints to
learn first: the program simply pauses on its first line. The plan and its later stages are in
`docs/plans/debugger.md`; stages 1 and 2 are built, with the explanations.

## What the person sees

- **Step** beside Run (⇧⌘R) saves the file and pauses on the first line that does something.
- The **step bar** above the code: **Next line** (F10), **Run on** (F5) and **Stop** (⇧F5). **Into
  streak()** (F11) and **Out of streak()** (⇧F11) are there only when they lead somewhere. Next
  line has the keyboard from the first pause, so Enter steps too.
- **Plain words** in the bar: "Just now: `count` went from `0` to `1`" and "Next: Take the next item
  of `days`…". For an error: what it means and where to look. These are fixed sentences, not a
  model's: there at once, always the same, and never made up.
- The line that just ran shows what it changed beside it (`count = 1`).
- **Explain this** writes a question with this line and its values in the Mentor's box. The person
  reads it and sends it, so with a cloud Mentor nothing leaves unasked.
- **Dots**, "stop here": a click beside a line number (or F9) sets one. **Run on** goes to the next
  dot, in any file, and with a dot anywhere **Step** runs to the first one instead of the first
  line. A click beside an empty line or a comment lands on the code below. Dots move with their
  lines, can change while the program is there, and are remembered per project. Quick open has
  "Remove all dots".
- **Values** in the Files panel's place: the function's variables, then the program's. What the
  last step changed is highlighted in yellow. Lists, dicts and objects open on a click.
- When the program fails it pauses on that line with the error's name and the values.
- `print` and `input()` work in the Terminal, where the program runs.

## How it works

```
StepBar, ValuesPanel ── useDebugger ── session.ts ── protocol.ts ── api.ts ══ Tauri ══ debugger.rs ── 127.0.0.1 ── debugpy ── the program, in the Terminal
```

- **Rust** (`src-tauri/src/debugger.rs`): finds the Python and debugpy, reads the file's first line
  of code (`debugger_first_line.py`) and says what each line does (`debugger_explain.py`; neither
  runs the file), and passes whole messages between
  the UI and debugpy. It never looks inside them.
- **UI** (this folder):
  - `api.ts`: the Tauri commands and events below.
  - `protocol.ts`: requests, answers and events of the Debug Adapter Protocol.
  - `session.ts`: one run, from the first pause to the end. Start here.
  - `values.ts`: which variables are worth showing, and what changed (pure).
  - `stops.ts`, `useStops.ts`: the dots (pure), and keeping them.
  - `words.ts`: what just happened, what an error means, the Mentor's question (pure).
  - `useDebugger.ts`: the hook; starting, installing, ending.
  - `StepBar.tsx`, `ValuesPanel.tsx`, `debugger.css`: what is drawn.

**debugpy** (MIT, by Microsoft) is not bundled: it has parts built for each Python version. The
step bar offers to install it on a click, with the project's pip or uv, into
`~/Library/Application Support/Huginn/debugpy/<version>`. The person's environment stays as it is.

| Command or event | Input / payload | Output |
| --- | --- | --- |
| `debugger_prepare` | `{ root, path }` | `{ python, starter, port, firstLine }`; `starter` is null when not installed. Fails with a sentence for a syntax error or a file with no code |
| `debugger_explain` | `{ root, path }` | per line number: `{ code, says, goes_into }` |
| `debugger_connect` | `{ port }` | the connection's id; waits up to 20 s |
| `debugger_send` | `{ id, json }` | nothing |
| `debugger_close` | `{ id }` | nothing |
| event `debugger-message` | `{ id, json }` | one message from debugpy |
| event `debugger-exit` | `id` | the connection ended |

## Public interface

From `src/modules/debugger` (index.ts):

| Name | What it does |
| --- | --- |
| `useDebugger({ root, stops, runInTerminal, showFile })` | The state and actions of stepping: `phase`, `pause`, `nextLine`, `start(path)`, `startAtTop()`, `step(kind)`, `stop()`, `install()`, `dismiss()`, `open(inside)`. |
| `useStops(root)` | The dots: `stops`, `toggle(path, text, line)`, `moved(path, lines)`, `clear()`. |
| `StepBar` | Props: `debugger` (the handle), `onAsk(question)`. Draws nothing while no program is stepped through. |
| `ValuesPanel` | Props: `open`, `debugger`. |

The editor draws the paused line and the note beside a line itself (`CodeEditor`'s `pausedLine` and
`lineNote`).

## Good to know

- debugpy listens on this Mac only (127.0.0.1), on a random free port, for one connection.
- Stepping goes into the person's own functions, never into a library's (`justMyCode`).
- With no project environment, stepping uses the Python the checks use, which can differ from the
  `python3` an active conda environment gives the Terminal.
- `debugger_start.py` starts the program (Rust puts it in the debugpy folder as `start.py`). It
  keeps debugpy's own files out of an error's message, so that starts at the person's code.

## Depends on

`setup_check` (`setupInstall`), `sessions` (keeping the dots), `terminal` (`shellQuote`), `ui_kit` (`Icon`), Tauri and React.

## Data it owns

The dots, per project, in the session store under "stops" (never in the project's folder). Values
are read at each pause and forgotten when stepping is put away.

## Example

```tsx
const { stops } = useStops(root);
const stepper = useDebugger({ root, stops, runInTerminal: (text) => type(text), showFile: (path) => open(path) });

<button onClick={() => stepper.start("/projects/habits/main.py")}>Step</button>
<StepBar debugger={stepper} onAsk={(question) => askMentor(question)} />
<ValuesPanel open debugger={stepper} />
```

## Tests

`session.test.ts` (a run against a stand-in debugpy), `values.test.ts`, `words.test.ts`, `stops.test.ts`, `useDebugger.test.ts`, and
the `tests` block in `debugger.rs`.
