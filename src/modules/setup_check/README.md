# setup_check

The Setup check screen: everything a learner needs before the Mentor can help, one row each,
with one Fix per missing piece. The aim is to get from opening the .dmg to a working Mentor
in under five minutes, without typing a Terminal command.

## Why it exists

Huginn uses the person's own Python, their own tools and their own local models. Before 0.1.0,
a missing piece showed up as a quiet note in some corner (the Tests tab, the footer, the
Models settings). The Setup check puts it all on one page, says in one sentence what is
missing, and offers the one click that fixes it.

## What it shows

A first walk through the editor. A read-only `setup.py` types itself, one line per thing Huginn
needs. Each line checks itself for real and says in its margin what it found. The design is
docs/design/setup-journey.html. On the first launch a short arrival view comes first.

| Stop | Line | Fix, offered with its exact command |
| --- | --- | --- |
| 1 Python | `python = find("python3")` | a list: Apple's Command Line Tools (`xcode-select --install`), `brew install python` and `uv python install` when those tools are here, or python.org's page |
| | `tools = detect("uv", "conda", "brew")` | none needed: Python's own venv and pip are enough |
| | `env = project.environment()` | `<python3> -m venv .venv` |
| | `pytest = env.find("pytest")` | install into the environment (below) |
| 2 Checks | `ruff = find("ruff")` | none needed in a real build |
| | `basedpyright = find("basedpyright")` | into the environment; else `uv tool install`; else Huginn's tools environment |
| 3 Models | `server = connect("ollama", "lm-studio")` | opens ollama.com/download and keeps looking |
| | `completions`, `mentor` | download through Ollama; only models that are missing |
| | `mentor.speed_test()` | after a download |
| 4 Your Mentor | `mentor.ask("hello")` | a real question to the Mentor's model |
| | `print(` | a real suggestion from Completions (an example, saying so, if it has none) |

Without a project, the environment and pytest lines are one amber line that waits for one.
Continue (⏎) always moves on; nothing has to be fixed to leave. Keys: Tab accepts, ↑↓ ⏎ choose,
⌘⏎ runs, ⌥/ explains (`useJourneyKeys.ts`). Every key has a button too.

**Install Fixes are fixed commands.** Rust (`install.rs`) works out the exact steps for each
`FixAction`. The line shows them in full and Tab (or the button) runs that very plan. The UI can
only name an action, never a command, and nothing goes into the Mac's system Python:

- An environment with pip: `<env python> -m pip install <package>`.
- Without pip (a `uv venv`): `uv pip install --python <env python> <package>` when uv is there,
  else `<env python> -m ensurepip` first.
- basedpyright with no project environment: `uv tool install basedpyright`, or without uv
  `installDebugpy`: `pip install --target ~/Library/Application Support/Huginn/debugpy/<version>
  debugpy`, for the debugger module, which offers it when it is first needed.
  `installBasedpyrightTools`: `<newest python3> -m venv ~/Library/Application Support/Huginn/tools`
  and pip in it. The language server looks there too.

**Models** (stop 3). A model that is chosen and answering is never replaced. Otherwise, with
Ollama, the Mentor's size is chosen from a list; sizes too big for this Mac's memory are off and
the biggest that fits is preselected:

| Choice | Model | Download | For Macs with |
| --- | --- | --- | --- |
| Light | qwen2.5-coder:3b | 1.9 GB | 8 GB |
| Balanced | qwen2.5-coder:7b | 4.7 GB | 16 GB |
| Careful | qwen2.5-coder:14b | 9.0 GB | 32 GB |

Completions gets qwen2.5-coder:1.5b. Then both are chosen for their roles and timed. Stop ends
the running download, and Ollama resumes it next time. Downloads go through the person's own
Ollama (`/api/pull`, see the model_settings README for why that endpoint is allowed).

The screen opens by itself on the first launch (`firstLaunch.ts`, one localStorage key).
**Settings ▸ Setup check ▸ Open** shows it again. **Start**, **Skip for now** and
**Look around first** return to where it was opened from.

## Public interface

From `src/modules/setup_check` (index.ts):

| Name | What it does |
| --- | --- |
| `SetupCheckView` | The screen. Props: `projectRoot` (or null), `models` (the model settings handle), `active`, `onDone`, and optional `theme` and `headerSlots` (ids of the header elements it draws into). |
| `SetupCheckSection` | The Settings page's row that reopens it. Props: `onOpen`. |
| `isFirstLaunch(storage)`, `markSetupSeen(storage)` | Whether the screen should open by itself. |
| `setupInstall(root, action)` | Runs one Fix. Also used by the New project panel to install pytest into a new `.venv`. |

## Files

- `journeyLines.ts`, `journeyModelLines.ts`: the lines of setup.py from the facts, pure. Start
  here; `journeyTypes.ts` has their shapes.
- `useJourney.ts`: gathers the facts and carries out what the person accepts.
  `useTypewriter.ts`, `useJourneyKeys.ts` and `useMentorHello.ts` are its parts.
- `SetupCheckView.tsx` lays out `ArrivalView`, `CodePanel` (with `SuggestionList`),
  `GuidePanel` (words in `guideText.ts`), `TerminalSheet`, `StatusBar` (footer and finish card)
  and `JourneyHeader`. Styles: src/styles/design/15-setup-journey.css and app.css.
- `rows.ts`: the eight checks as plain rows, for the footer and the finish card.
- `modelChoices.ts`, `localServers.ts`, `firstLaunch.ts`, `highlight.ts`: small, pure.
- `useSetupCheck.ts`, `useLocalServers.ts`, `useGetModels.ts`: React hooks for the real work.
- `api.ts`: every Tauri call in the module. `SetupCheckSection.tsx`: the Settings row.

## The Rust half

| File | Job |
| --- | --- |
| `src-tauri/src/setup_check.rs` | The commands. |
| `src-tauri/src/setup_check/machine.rs` | What this Mac has: Pythons, uv, Conda, Homebrew, the tools folder. |
| `src-tauri/src/setup_check/status.rs` | Looks at what is installed. Reuses the `checks` module's `find_python`, `find_ruff` and `find_project_tool`. |
| `src-tauri/src/setup_check/install.rs` | The fixed install plans, and running one. |

| Command | Input | Output |
| --- | --- | --- |
| `setup_check_status` | `{ root }` (or null) | `{ python, pythonFound, pythonFixes, managers, environment, pytest, ruff, basedpyright, memoryBytes }`; the tools each `{ state, detail, fix: { action, command } \| null }` |
| `setup_install` | `{ root, action, requestId }` (root and requestId may be null) | `{ command, ok, output }`; rejects only when there is nothing to install into |
| `setup_open_page` | `{ page: "ollama" \| "python" }` | nothing; opens that fixed address in the browser |

While an install runs, Rust emits `setup-install` events: `{ kind: "line", requestId, text }` for
each line printed, then `{ kind: "done", requestId, ok, output }`.

The speed test shows seconds, not tokens per second: the OpenAI-compatible API, the only one
model calls may use (AGENTS.md), reports no generation time, and dividing the tokens by the
whole call would count loading the model too.

## Depends on

`model_settings` (the handle, `serverInfo`, `pullModel`, the speed test, streaming), `prompts`,
`mentor_chat` (`MarkdownView`), `ui_kit` (the concept art), and Tauri. Rust: `checks`, `project_setup`.

## Data it owns

One localStorage key, `huginn.setup-check-seen.v1`. Fixes write into the project: its `.venv`,
and packages in it; or into `~/Library/Application Support/Huginn/tools`. Get models adds endpoints and role choices to the model settings.

## Known limits

- Leaving the screen during Get models lets the download finish in Ollama, but the roles are
  not set then. Open the Setup check again and click Get models: models Ollama already has are
  skipped, and the roles are set.
- LM Studio downloads its own models, so with LM Studio the screen only says where to pick them.

## Example

```tsx
import { SetupCheckView, isFirstLaunch, markSetupSeen } from "../setup_check";

const [screen, setScreen] = useState(() => (isFirstLaunch(localStorage) ? "setup" : "start"));
<SetupCheckView projectRoot={project?.root ?? null} models={models} active
  onDone={() => { markSetupSeen(localStorage); setScreen("start"); }} />;
```

## Tests

`journeyLines.test.ts`, `journeyKeys.test.ts`, `rows.test.ts`, `modelChoices.test.ts`, `localServers.test.ts` and `firstLaunch.test.ts` (UI).
In Rust, the `tests` blocks in `status.rs` and `install.rs`, and `model_pull.rs` (against a fake
Ollama).
