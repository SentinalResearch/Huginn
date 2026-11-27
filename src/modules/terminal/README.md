# terminal

A real shell in a panel at the bottom of the window, started in the project folder.

## Why it exists

Running code is part of learning it. The person runs `python main.py` or `pytest` here instead
of switching to another app. Later, the `run_records` module will record each run (command,
exit code, trimmed output, code version) here so the mentor can see what happened.

## Public interface

From `src/modules/terminal` (index.ts):

| Name | What it does |
| --- | --- |
| `TerminalPanel` | Props: `cwd` (folder to start in), `theme`, `command` (`{ id, text }` to type and run; a new `id` runs it). Starts a shell on mount, stops it on unmount or when `cwd` changes. Theme changes recolor without restarting the shell. |
| `runCommandFor(path, hasVenv)` | The Run file command: `python3 '<path>'`, or `.venv/bin/python` when the project has a `.venv`. Null for files it can't run. |
| `shellQuote(text)` | Quotes a path so the shell sees it as one word. |

## The two halves

- **Rust** (`src-tauri/src/terminal.rs`): starts the person's login shell (`$SHELL -l`, zsh by
  default) in a pseudo-terminal with `portable-pty`, and streams its output to the UI.
- **UI** (this folder): `api.ts` wraps the commands and events; `TerminalPanel.tsx` draws it
  with xterm.js.

| Command or event | Input / payload | Output |
| --- | --- | --- |
| `terminal_open` | `{ cwd, cols, rows }` | terminal id (number) |
| `terminal_write` | `{ id, data }` | nothing |
| `terminal_resize` | `{ id, cols, rows }` | nothing |
| `terminal_close` | `{ id }` | nothing |
| event `terminal-output` | `{ id, data }` | sent for every chunk the shell prints |
| event `terminal-exit` | `id` | sent once when the shell ends |

The Rust side holds back half of a multi-byte character at the end of a read until the rest
arrives, so emoji and accented letters never show up garbled (see `take_complete_text`).

## Depends on

xterm.js (`@xterm/xterm`, `@xterm/addon-fit`), Tauri commands and events, React.

## Data it owns

The running shell processes, in memory only. Models never run commands here; only the person does.

## Example

```tsx
import { TerminalPanel } from "../terminal";

<TerminalPanel cwd="/Users/me/project" theme="dark" command={{ id: 1, text: "python3 main.py" }} />;
```

## Tests

`shellQuote.test.ts` (UI) and the `tests` block in `terminal.rs` (text splitting). The panel
itself is checked by running the app.
