# AGENTS.md

Rules for any AI agent (Claude, Codex, Cursor, or others) and any human working in this repository.
This is the single source of truth. `CLAUDE.md` only points here, so edit this file, not that one.

## What this project is

A learning-first local code editor for macOS. Instead of writing code for the person and leaving
them blind to it, the editor teaches and speeds up their own writing and understanding of code.

Planned stack (from the design doc, not built yet): Tauri 2 shell, Monaco editor, Pyright and Ruff
for Python, xterm.js terminal, libgit2, SQLite for local data, and local models over
OpenAI-compatible endpoints (Ollama, LM Studio). Python is the first supported language.
All models run locally. Keep it simple.

Planned parts: orchestrator, model settings, suggestions, proactive mentor, terminal run records,
project space, learner profile.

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

The app is organized as modules, one per feature or concern (for example `orchestrator`,
`model_settings`, `suggestions`, `mentor`, `run_records`, `project_space`, `learner_profile`).
Each module must be understandable on its own.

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
  scattered across features.
- **Tests sit next to the module** and double as usage examples. A reader should be able to learn
  the module from its tests.

## 4. Local and private by default

- All model calls go to local OpenAI-compatible endpoints the person configured. Never add a
  call to a cloud service or telemetry without the person's explicit approval.
- Never commit secrets, API keys, tokens, or personal data.

## 5. How agents work here

- **Do not scaffold app code until the person asks.** Right now the repo holds only these rules.
- **Ask before pushing, creating a remote, or publishing anything.** Local commits are fine.
- Keep each change small and focused on one thing, with a clear commit message that says what
  changed and why.
- Before finishing a change, check it against this file: Is every new piece documented? Is it
  simple to read? Does it respect module boundaries? Did the module README change if behavior did?
- If a rule here blocks a reasonable change, say so and propose an update to this file rather
  than quietly ignoring it.
