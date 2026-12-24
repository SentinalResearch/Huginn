# terminal

The Terminal panel docked under the code: a real shell, the project's test results and its
problems, in three tabs (mockup: `#term`, `.sheet.term`).

## Why it exists

Running code is part of learning it. The person runs `python main.py` or `pytest` here instead
of switching to another app. The Tests and Problems tabs show the `checks` module's results as
plain rows, and after a failing run the Mentor names what the failure is about, in one line,
without giving the fix. What the shell shows can be read (`onReader`) so the Mentor sees runs
and tracebacks too (the `run_records` module).

## What the panel shows

- Header: tabs **Terminal**, **Tests** (count; red when tests fail), **Problems** (count), the
  session label "zsh · .venv" (shell from Rust, environment from `checks.environment`), and icon
  buttons: run file, run tests (switches to Tests), new terminal (another shell beside the one
  in use; ⌥-click puts it underneath), clear, close.
- **Terminal**: the live shell (xterm.js), JetBrains Mono 12.5/20, coloured with the design
  tokens in light and dark. It keeps running while the panel is hidden. There can be several
  shells, laid out with ui_kit's SplitView (`useShells.ts`): drag a divider to resize them, drag
  a shell's title ("zsh 2") onto another shell's side to move it, × closes it (closing the last
  one starts a fresh shell). A press in a shell makes it the one in use: Run file, Stop,
  Clear and the Mentor's reading of the terminal go to that shell. Moving a shell never
  restarts it.
- **Tests**: ✓ name and time, ✕ name and the one-line reason (row tinted). Before any run:
  "No test run yet. Run tests ⌘U", or the checks note (for example how to install pytest).
  When pytest or Ruff is missing, **Install pytest and Ruff** types the environment's own
  `pip install pytest ruff` into the shell (needs `onRunCommand`); nothing installs without it.
- **Problems**: "habits.py:16  message  Ruff · hint", or "No problems found." / the Ruff note
  (with the same install button when Ruff is missing).
  A click (or Enter) on a test or problem row opens the test or the problem's line.
- **Top edge**: drag to make the panel taller or shorter; double-click for the normal 208 px.
  The edge shows a thin accent line on hover and while dragging.
- **"Mentor read this run: …  Ask →"**: after a failing run, one line (≤ 30 words) from the
  Mentor model with thinking off. "Ask →" calls `onAskMentor`. No model, or one in the cloud, no line.

## Public interface

From `src/modules/terminal` (index.ts):

| Name | What it does |
| --- | --- |
| `TerminalSheet` | The whole panel. Props: `cwd`, optional `startCommand`, `theme`, `open`, `onClose`, `command`, `checks`, `onAskMentor`, and optional `onRunFile` (the run file button; disabled when missing), `models` (for the mentor line), `tabSignal` (`{ tab: "terminal" | "tests" | "problems", id }`; a new `id` switches to that tab), `onOpenTest(file, name)` and `onOpenProblem(file, line)` (a row click), `height` with `onResize(px)` / `onResetHeight()` for the draggable top edge (`ResizeEdge.tsx`; no edge without them), `onRunCommand(text)` (the install button), and `onReader(read)` (see `TerminalPanel`). |
| `TerminalPanel` | Just the shell. Props: `cwd`, `theme`, `command` (`{ id, text, raw? }`; a new `id` runs it), optional `clearSignal` (a new value clears the screen) and `startCommand` (typed into each new shell once, after its first prompt is drawn so it shows only once, e.g. `source .venv/bin/activate` or `conda activate ai_env`, so the project's environment is active; the Code screen gets it from the project's `.learneditor.json`). Starts a shell on mount, stops it on unmount or when `cwd` changes. Optional `onReader(read)`: gets a function returning the newest screen lines as plain text (wrapped rows joined), or null when the terminal goes; the Code screen turns them into the Mentor's terminal record with `run_records`. |
| `STOP_KEY` | Ctrl+C, for a Stop command (`{ id, text: STOP_KEY, raw: true }`). |
| `runCommandFor(path, hasVenv)` | The Run file command: `python3 '<path>'`, or `.venv/bin/python` when the project has a `.venv`. Null for files it can't run. |
| `shellQuote(text)` | Quotes a path so the shell sees it as one word. |

## The two halves

- **Rust** (`src-tauri/src/terminal.rs`): starts the person's login shell (`$SHELL -l`, zsh by
  default) in a pseudo-terminal with `portable-pty`, and streams its output to the UI.
- **UI** (this folder): `api.ts` wraps the commands and events; `TerminalPanel.tsx` draws the
  shell with xterm.js; `TerminalSheet.tsx` is the panel; `useShells.ts` its shells and their layout; `CheckPanes.tsx` the Tests and Problems
  tabs; `sheetText.ts` the small labels; `runReading.ts` + `useRunReading.ts` the mentor line.

| Command or event | Input / payload | Output |
| --- | --- | --- |
| `terminal_open` | `{ cwd, cols, rows }` | terminal id (number) |
| `terminal_write` | `{ id, data }` | nothing |
| `terminal_resize` | `{ id, cols, rows }` | nothing |
| `terminal_close` | `{ id }` | nothing |
| `terminal_shell_name` | nothing | the shell's name, e.g. `"zsh"` |
| event `terminal-output` | `{ id, data }` | sent for every chunk the shell prints |
| event `terminal-exit` | `id` | sent once when the shell ends |

The Rust side holds back half of a multi-byte character at the end of a read until the rest
arrives, so emoji and accented letters never show up garbled (see `take_complete_text`).

## Depends on

xterm.js (`@xterm/xterm`, `@xterm/addon-fit`), Tauri commands and events, React; the `checks`
module (types only; the parent passes `checks`) and `model_settings` (`chat`, `chatOptionsFor`)
for the mentor line, and `run_records` (`joinWrappedRows`) for reading the screen.

## Data it owns

The running shell processes, in memory only. Models never run commands here; only the person
does. The mentor only reads the failure text of test runs.

## Example

```tsx
import { TerminalSheet } from "../terminal";

<TerminalSheet
  cwd={project.root}
  theme="light"
  open={terminalOpen}
  onClose={() => setTerminalOpen(false)}
  command={command}
  checks={checks}
  models={models}
  onRunFile={() => setCommand({ id: Date.now(), text: runCommandFor(path, hasVenv)! })}
  onAskMentor={() => setMentorOpen(true)}
/>;
```

## Tests

`shellQuote.test.ts` and `sheetText.test.ts` (labels and the mentor line's prompt and clean-up),
and the `tests` block in `terminal.rs`. The panel itself is checked by running the app.
