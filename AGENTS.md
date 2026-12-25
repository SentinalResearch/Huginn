# AGENTS.md

Rules for any AI agent (Claude, Codex, Cursor, or others) and any human working in this repository.
This is the single source of truth. `CLAUDE.md` only points here, so edit this file, not that one.

## What this project is

**Huginn**: a learning-first local code editor for macOS. Instead of writing code for the person and leaving
them blind to it, the editor teaches and speeds up their own writing and understanding of code.

Python is the first supported language, macOS (Apple Silicon) the first platform. Models run
locally (one opt-in exception, see section 4). Keep it simple. Full design: "Learning-first code editor: product and architecture
design" (the "Build vs reuse" section is the source for the stack and modules below).

Built so far: the editor shell (milestone 1) and the LLM layer: `model_settings` (servers,
per-role thinking and options, streaming, load and unload), `ghost_text` (help levels),
`mentor_chat` (the Mentor and Planner inspector), `prompts`, `ui_kit`, `language_server` (basedpyright), and the first part of
`run_records` (recent terminal output for the Mentor), `code_map` (the Map page), and
`setup_check` (the Setup check screen and Get models, version 0.1.0). The other modules in
"Our modules" are the agreed plan and are not built yet.

**Visual design:** the app's markup and page structure come from `docs/design/mentor-editor.html`
("Mentor editor, new design"); its look (colours, type, header, controls) follows Sentinal
Research's website, sentinalresearch.com, through the layer in `src/styles/brand/`, which loads
last and wins. See `docs/design/README.md`, "The brand look". The Map page comes from the newer
"Huginn: design directions" mockup (its Map tab); its CSS is `src/styles/design/14-map.css`. The
mockup's stylesheet is copied verbatim into `src/styles/design/` (numbered parts, loaded in order);
components use the mockup's own class names and markup. Rules: 4 px grid (spacing 4 8 12 16 24 32
48 64), square corners (only message bubbles are rounded), thin rules instead of boxes and
shadows, warm paper with one blue and a soft yellow highlight, Archivo for everything you read
(titles bold and tight, with a blue full stop: `TitleText`), JetBrains Mono for code and small
labels, all bundled from npm. The code comes first: no bar, gap or label may take room from it
without a reason; everything else comes when called. Never edit the design files to change the
look: change `src/styles/brand/`, and put rules the real Mac window needs in
`src/styles/app.css`, each with a comment. Icons come from `ui_kit` (`Icon`,
`FileIcon`), not from new inline SVGs.

### Project layout

```
src-tauri/          Rust core (Tauri). One file or folder per module under src/.
  src/lib.rs        Wiring only: registers each module's commands.
src/                UI (React + TypeScript).
  App.tsx           Router and shared state (screen, project, plan, models, checks). No feature logic.
  shell/            The header (changes per screen), appearance, recent projects.
  screens/<name>/   One folder per screen (start, plan, code, map, project, close). Props contract
                    in screens/types.ts. Screens never import each other.
  styles/           design/ (the mockup's CSS, verbatim), app.css (window overrides) and
                    brand/ (the look, loaded last).
  modules/<name>/   One folder per module, with README.md, index.ts and tests.
```

A module with a Rust half and a UI half keeps one README, in `src/modules/<name>/`, that covers
both halves and lists the commands between them.

### Commands

| What | Command |
| --- | --- |
| Install packages | `npm install` |
| Fetch the bundled Ruff (once per checkout; Tauri needs it to build) | `npm run fetch-ruff` |
| Run the app in development (hot reload) | `npm run tauri dev` |
| Build the macOS app and its .dmg | `npm run tauri build` (output: `src-tauri/target/release/bundle/macos/` and `dmg/`; releasing: `docs/RELEASING.md`) |
| UI tests | `npm test` |
| UI type-check | `npm run typecheck` |
| Rust tests | `cd src-tauri && cargo test` |
| Live model checks (optional, needs a model server) | `cd src-tauri && MODEL_URL=http://localhost:11434 cargo test --test live_models -- --ignored --nocapture` |

Run all tests and the type-check before calling a change done.

### Editor shell modules (milestone 1, built)

| Module | What it does |
| --- | --- |
| `files` | Open Folder dialog, the file tree, reading and saving files. |
| `editor` | Monaco, the tab row, and the open-files state. |
| `terminal` | A real login shell in a panel (xterm.js + portable-pty), with a result tag on each command, colours for errors and links into the code. |
| `git` | Read-only git status, shown as markers in the file tree. |

### Build vs reuse

We reuse proven parts for everything a normal editor already does, and write our own code only
for what makes this product different: the models, the mentor, and the project space.
**Never hand-build something a reused component below already does.** If a reused part falls
short, say so and propose a change here first.

| Need | Reused component |
| --- | --- |
| App shell, windows, menus, file access | Tauri 2 (Rust) |
| UI framework | React + TypeScript + Vite, plain CSS |
| Code editor, ghost text, diff view, inline comments | Monaco Editor |
| Python language features | basedpyright (LSP over stdio), connected to Monaco by our small `language_server` module. Not bundled (it is a Node program): the Setup check installs it on a click with `pip install basedpyright` in the project's `.venv` (the PyPI package carries its own Node), or `uv tool install basedpyright`, or into Huginn's own tools environment. monaco-languageclient was planned, but its current version replaces `monaco-editor` with ~35 `@codingame/monaco-vscode-*` packages; see src/modules/language_server/README.md. |
| Formatting and linting | Ruff, bundled inside the app as a Tauri sidecar (`bundle.externalBin`; the pinned release, fetched by `npm run fetch-ruff`). The project's own Ruff still wins. |
| Terminal | xterm.js in the UI, portable-pty in Rust |
| Stepping through code | debugpy, driven by our small `debugger` module over the Debug Adapter Protocol. Not bundled (it is built per Python version): installed on a click into Huginn's own folder. |
| Git | git2 (libgit2 for Rust) |
| Local storage | SQLite via rusqlite |
| Model calls | OpenAI-compatible HTTP API via reqwest (Ollama, LM Studio, Unsloth, llama.cpp, vLLM; OpenRouter as an opt-in) |
| Keeping the OpenRouter key | macOS Keychain via security-framework |
| Python environments and tests | the person's own Python, venv or uv, and pytest |

Model calls use only the OpenAI-compatible API. Do not add a vendor-specific SDK.
One exception, for managing models rather than calling them: the OpenAI-compatible API cannot
list loaded models, load, unload or download them, so `model_server.rs` and `model_pull.rs` use
the servers' own management endpoints (Ollama's `/api/tags`, `/api/ps`, `/api/generate`,
`/api/pull`; LM Studio's `/api/v1/models`). Still plain HTTP to the person's own server, and a
download (`/api/pull`) starts only from a click. See the model_settings README.

### Our modules

These are the only parts we write ourselves. Each one is a self-contained module (see section 3).

| Module | What it does |
| --- | --- |
| `orchestrator` (Rust) | Routes each event to the right model tier, builds context (code, diff, terminal run records, plan, learner profile), detects checkpoints and milestones. |
| `model_settings` (built) | Endpoints, the model list per endpoint, a model per role (Completions, Mentor, Planner), and a speed test. Holds the model client (`model_client.rs`). |
| `ghost_text` (built) | Small-model inline completions with the Full line, Hint and Off help levels. |
| `mentor` | Reviews, hint ladder, proactive "another way" and milestone cards, explain-my-code. The chat part is built as `mentor_chat`. |
| `run_records` (first part built) | Captures each terminal run: command, exit code, trimmed output, and the code version it ran against. Built so far: the recent terminal output, trimmed, for the Mentor. |
| `project_space` | Kickoff wizard, plan file (`project.plan.json` and `PLAN.md`), to-do board, milestones, notes, session log. |
| `learner_profile` | Concepts seen, used and explained; drives help levels. |
| `prompts` (built) | Versioned prompt files, one per role, tuned for small local models. |
| `ui_kit` (built) | Small display pieces shared by modules, such as the progress bar and split panes (editor groups, several terminals). |
| `project_setup` (built) | New projects: folder, git, Python environment (venv, Conda, existing), `.learneditor.json`. |
| `checks` (built) | Runs pytest and Ruff for the Tests and Problems tabs. |
| `code_map` (built) | The Map page's picture of the code: functions per file, calls, data files and tests, read with Python's `ast` (never run); line notes from the Mentor, cached. |
| `language_server` (built) | Runs basedpyright for the open project and connects it to Monaco: hover, completions, signature help, go to definition, rename, go to symbol, type errors. |
| `debugger` (stages 1 and 2 built) | Step through a file line by line, or run to a dot beside a line, and see what every variable holds; says in plain words what each step does; pauses where the program fails. Later stages: `docs/plans/debugger.md`. |
| `keyboard` (built) | Every keyboard shortcut in one list on the Settings page; the Code screen's own shortcuts can be changed there. |
| `setup_check` (built) | The Setup check screen: Python, environment, pytest, Ruff, basedpyright, model server and models, each with one Fix; Get models downloads models through Ollama. |
| `sessions` (built) | Remembers chats, open tabs and work time per project (SQLite in the app's data folder, never in the project). |

Whether each of these needs a Rust half, a UI half, or both is decided when it is first built,
following the project layout above.

## The core rule

This codebase is itself a teaching tool. Someone reading any part of it should understand what it
does and why, without help and without reading the rest of the code first. Every rule below
serves that goal. When a rule and cleverness conflict, the rule wins.

## 1. Every piece of code is explained and documented

- **Every file** starts with a header comment that says what the file is for, what it depends on,
  and where it fits in the app (which module, who calls it).
- **Every public function, method, class, type, and component** has a doc comment (docstring,
  JSDoc/TSDoc, or `///` in Rust) that states:
  - what it does, in one plain sentence,
  - its inputs and outputs, including units and allowed values,
  - errors it can raise or return,
  - side effects (writes to disk, network calls, model calls, state changes).
- **Private helpers** get at least a one-line comment saying why they exist.
- **Comments explain why, not just what.** The code shows what happens. Comments say why it is
  done this way, what was rejected, and what would break if it changed.
- **Non-obvious logic** (algorithms, regexes, protocol details, workarounds, magic numbers) gets an
  inline comment right where it happens. Name constants instead of leaving bare numbers.
- **Every change updates the docs it touches.** A stale comment is a bug. If you change behavior,
  fix the header, doc comments, and module README in the same change.

## 2. Simple to read

- Prefer plain, boring, obvious code over short or clever code. A beginner should be able to follow it.
- Use full, descriptive names (`learner_profile`, not `lp`; `fetch_suggestions`, not `fs`).
- Keep functions small and doing one thing. If you need "and" to describe it, split it.
  Aim for under about 40 lines per function.
- Keep files focused. If a file passes about 300 lines, consider splitting it by responsibility.
- Avoid deep nesting. Return early instead of stacking `if` blocks.
- No hidden magic: no metaprogramming, monkey-patching, or implicit global state unless there is
  no reasonable alternative, and then document it loudly.
- Add a dependency only when it clearly saves more complexity than it adds. Say why in the PR or
  commit message.
- Use the language's standard formatter and linter (Ruff for Python, Prettier/ESLint for
  TypeScript, rustfmt/clippy for Rust) once they are set up.

## 3. Self-contained modules

The app is organized as the modules listed above, one per feature or concern. Each module must
be understandable on its own.

- **One folder per module**, holding its code, its tests, and a `README.md`.
- **Each module `README.md`** explains, in plain language:
  - what the module does and why it exists,
  - its public interface (what other modules may call),
  - what it depends on,
  - the data it owns or stores,
  - a short example of using it.
- **A small, explicit public interface.** Each module exposes its API through one entry point
  (for example `index.ts`, `__init__.py`, or `mod.rs`). Other modules import only from that entry
  point, never from a module's internal files.
- **No circular dependencies.** If two modules need each other, move the shared part into its own
  module or pass it in.
- **Pass dependencies in, don't reach out.** A module receives what it needs (config, storage,
  model client) as arguments, so it can be read, tested, and reused alone.
- **Shared types and contracts** live in a dedicated shared module with their own docs, not
  scattered across features. This includes the Tauri commands and events between the Rust core
  and the UI: each one is documented once, with its payload, on both sides.
- **Wrap reused libraries at the edge.** Code that talks to Monaco, xterm.js, git2, rusqlite or
  a model endpoint sits in one clearly named file per module, so the rest of the module reads in
  our own terms and a reader can see exactly where the library is used.
- **Tests sit next to the module** and double as usage examples. A reader should be able to learn
  the module from its tests.

## 4. Local and private by default

- All model calls go to local OpenAI-compatible endpoints the person configured. Never add a
  call to a cloud service or telemetry without the person's explicit approval.
- **The one approved exception is OpenRouter**, off until the person turns it on with their own
  key. Its rules are enforced in one file, `src-tauri/src/cloud.rs`, which every model request
  passes: free models only, no providers that keep the data, never ghost text, key in the macOS
  Keychain. Do not loosen them, and do not add another service without asking.
- **Nothing goes to the cloud unasked.** Work the app starts by itself (an idea after a save, a
  drafted message) uses `automaticChoiceFor(role)`, which is null for a cloud model, or shows an
  `AskCloudButton` first. Wherever a person types to a cloud model, show `CloudNote`.
- Never commit secrets, API keys, tokens, or personal data.

## 5. How agents work here

- **Build one milestone at a time**, in the order of the design doc, and only when the person asks.
- **Ask before pushing, creating a remote, or publishing anything.** Local commits are fine.
- Keep each change small and focused on one thing, with a clear commit message that says what
  changed and why.
- Before finishing a change, check it against this file: Is every new piece documented? Is it
  simple to read? Does it respect module boundaries? Did the module README change if behavior did?
- If a rule here blocks a reasonable change, say so and propose an update to this file rather
  than quietly ignoring it.
