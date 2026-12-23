# language_server

Python smarts in the editor, from basedpyright: hover, completions, parameter hints, go to
definition, rename, go to symbol, and type errors underlined as you type.

## Why it exists

A learner reads code far more than they write it. Pointing at a name to see its type and
docstring, ⌘-clicking to jump to where it was defined, and seeing a type mistake the moment it
is typed all help them understand their own code instead of guessing. basedpyright (the
open-source fork of Pyright) already knows Python; this module connects it to Monaco.

## How it works

```
Monaco ── monacoProviders.ts / monacoSync.ts ── session.ts ── rpc.ts ── api.ts ══ Tauri ══ language_server.rs ── basedpyright-langserver --stdio
         (editor features)                    (lifecycle)  (JSON-RPC) (commands)          (process + framing.rs)
```

- **Rust** (`src-tauri/src/language_server.rs`, `language_server/framing.rs`): finds
  `basedpyright-langserver` like the checks module finds Ruff (the project's `.venv/bin`, the
  project's Python's folder, then PATH and `~/.local/bin`), runs it with `--stdio` in the
  project folder, and moves whole messages: `Content-Length` framing is cut on a reader thread
  and each message is emitted as an event. Rust never reads the JSON. One server at a time.
- **UI** (this folder):
  - `api.ts`: the Tauri commands and events below.
  - `rpc.ts`: JSON-RPC 2.0 (requests with ids, responses, notifications, cancel). No Tauri, no Monaco.
  - `session.ts`: start, `initialize` with our capabilities, `initialized`, the settings basedpyright
    asks for (`settingsFor`), and a polite `shutdown`/`exit` on stop.
  - `monacoSync.ts`: sends each project Python model to the server (`didOpen`, whole-text
    `didChange`, `didClose`), shows diagnostics as markers (owner `basedpyright`), and opens other
    files for go to definition (a Monaco editor opener).
  - `monacoProviders.ts`: hover, completion (+ resolve, auto-imports), signature help,
    definition, rename (+ prepare), document symbols.
  - `convert.ts`: pure conversions (LSP counts from 0, Monaco from 1; kinds; workspace edits).
  - `lspTypes.ts`: the dozen LSP shapes used, written out from the 3.17 spec.
  - `usePythonSmarts.ts`: the hook the Code screen calls.

### Why not monaco-languageclient

AGENTS.md planned monaco-languageclient. Its current version (11) works only on top of the
`@codingame/monaco-vscode-*` packages (about 35 of them) that replace `monaco-editor` itself,
which would mean rebuilding the themes, ghost text and gutter marks on a different editor. The
part we need (one server, six features, full-text sync) is small, so this module speaks LSP
directly with no new dependency. See "Build vs reuse" in AGENTS.md.

## Public interface

From `src/modules/language_server` (index.ts):

| Name | What it does |
| --- | --- |
| `usePythonSmarts(root, deps)` | Runs basedpyright for the project while mounted and connects it to Monaco. `deps`: `openLocation(path, line, column)` (go to definition into another file) and `editOtherFile(path, change)` (rename reaching into another file: the caller edits an open tab, or writes a closed file). Returns `{ state: "starting" \| "ready" \| "off", note }`; `note` says why smarts are off, with how to install basedpyright. |
| `applyTextEdits(text, edits)` | Applies LSP text edits to a whole text. |
| `MARKER_OWNER` | `"basedpyright"`, the Monaco marker owner of its squiggles. |

Keys (Monaco's own): point at a name for hover, ⌃Space for completions (they also open after
"."), F12 or ⌘-click for go to definition, F2 to rename, ⌘⇧O to go to a symbol in the file.

## Commands between the halves

| Command / event | Input | Output |
| --- | --- | --- |
| `language_server_start` | `{ root }` | `{ id, python, note }`: `id` null when it could not start, `note` says why |
| `language_server_send` | `{ id, json }` (one LSP message) | nothing; fails when that server is not running |
| `language_server_stop` | `{ id }` | nothing; ignored if a newer server is running |
| event `language-server-message` | | `{ id, json }`, one LSP message from the server |
| event `language-server-exit` | | `id`, once, when the server's output ends |

## Settings sent to basedpyright

`python.pythonPath` is the project's Python (so imports from `.venv` resolve), and analysis uses
`typeCheckingMode: "standard"` and `diagnosticMode: "openFilesOnly"`. basedpyright's own default
("recommended") reports far more than a learner can act on. A project's `pyrightconfig.json` or
`[tool.basedpyright]` in `pyproject.toml` still wins.

## Depends on

The `editor` module's `monaco`; the `checks` module's tool finder (Rust). basedpyright itself is
the person's install, found in the project's `.venv`, next to its Python, or on the search path
(with `~/.local/bin`, where `uv tool install` puts it, and Huginn's own tools environment, where the Setup check can). This module downloads nothing and never
touches the network.

### How basedpyright gets installed (and why it is not bundled)

Ruff is one static program, so Huginn ships it inside the app (see the checks module).
basedpyright is a Node program: bundling it would mean bundling Node and its packages too,
about 100 MB that would need its own updates. The simplest reliable route is the one Python
already offers: the PyPI package `basedpyright` carries its own Node, so a plain pip install
works on a Mac with no Node at all.

So the Setup check (src/modules/setup_check) has a **Fix** button for it, which shows and then
runs, on the click only, `.venv/bin/python -m pip install basedpyright` in the project's own
environment. A project without an environment gets `uv tool install basedpyright` instead when
uv is installed (one copy for every project). The note in the tab row points to the Setup check.

## Data it owns

None on disk. In memory: the running server and the latest diagnostics per file.

## Example

```tsx
const smarts = usePythonSmarts(project.root, {
  openLocation: (path, line) => files.revealLine(path, line),
  editOtherFile: (path, change) => files.replaceInFiles([path], change),
});
// smarts.state === "off" → show smarts.note quietly.
```

## Tests

`rpc.test.ts` (JSON-RPC), `convert.test.ts` (conversions), `session.test.ts` (settings), and in
Rust `framing.rs` (wire format) plus an ignored live test that starts a real server:
`cd src-tauri && BASEDPYRIGHT=/path/to/basedpyright-langserver cargo test language_server -- --ignored`.
