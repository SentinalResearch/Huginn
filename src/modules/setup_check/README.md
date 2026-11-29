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

| Row | Green when | Fix |
| --- | --- | --- |
| Python found | a Python 3 is on this Mac (`project_setup`'s detection) | **Get Python** opens python.org's download page |
| The project's environment | the project's Python is its own `.venv` or Conda env | `<python3> -m venv .venv` |
| pytest in it | `python -c "import pytest"` works in that Python | `.venv/bin/python -m pip install pytest` |
| Ruff | Ruff is found (the project's, the person's, or the one bundled with Huginn) | none needed in a real build |
| basedpyright | `basedpyright-langserver` is found | `.venv/bin/python -m pip install basedpyright`, or `uv tool install basedpyright` without a project environment |
| Model server reachable | any model endpoint answers | **Get Ollama** opens ollama.com/download |
| A Completions model chosen | chosen, and its server lists it | **Get models** |
| A Mentor model chosen | the same | **Get models** |

Amber means it works partly, or needs a project first (the project rows wait for one). Red
means it is missing.

**Install Fixes are fixed commands.** Rust (`install.rs`) works out the exact program and
arguments for each of the four actions (`makeVenv`, `installPytest`, `installRuff`,
`installBasedpyright`). The row shows that command, and the click runs that very plan. The UI
can only name an action, never a command, and a Fix installs only into the project's own
environment, never into the Mac's system Python.

**Get models** (`ModelSetup.tsx`) looks for Ollama (localhost:11434) and LM Studio
(localhost:1234), and adds a server that answers to the model settings. With Ollama it offers
up to three Mentor sizes. Sizes too big for this Mac's memory are off, and the biggest that
fits is preselected:

| Choice | Model | Download | For Macs with |
| --- | --- | --- | --- |
| Light | qwen2.5-coder:3b | 1.9 GB | 8 GB |
| Balanced | qwen2.5-coder:7b | 4.7 GB | 16 GB |
| Careful | qwen2.5-coder:14b | 9.0 GB | 32 GB |

One click downloads qwen2.5-coder:1.5b for Completions and the chosen Mentor model, each with
a progress bar. It then chooses them for their roles and runs the speed test. A model Ollama
already has is skipped. Stop ends the running download, and Ollama resumes it next time.
Downloads go through the person's own Ollama (`/api/pull`, see the model_settings README for
why that endpoint is allowed).

The screen opens by itself on the first launch (`firstLaunch.ts`, one localStorage key).
**Settings ▸ Setup check ▸ Open** shows it again. **Start** (or **Continue anyway**) returns to
where it was opened from.

## Public interface

From `src/modules/setup_check` (index.ts):

| Name | What it does |
| --- | --- |
| `SetupCheckView` | The screen. Props: `projectRoot` (or null), `models` (the model settings handle), `active`, `onDone`. |
| `SetupCheckSection` | The Settings page's row that reopens it. Props: `onOpen`. |
| `isFirstLaunch(storage)`, `markSetupSeen(storage)` | Whether the screen should open by itself. |
| `setupInstall(root, action)` | Runs one Fix. Also used by the New project panel to install pytest into a new `.venv`. |

## Files

- `rows.ts`: the eight rows as plain data. Start here.
- `modelChoices.ts`: the models Get models offers, by memory.
- `localServers.ts`: Ollama's and LM Studio's default addresses, as endpoints.
- `firstLaunch.ts`: shown once.
- `api.ts`: every Tauri call in the module.
- `useSetupCheck.ts`, `useLocalServers.ts`, `useGetModels.ts`: React hooks.
- `SetupCheckView.tsx`, `ModelSetup.tsx`, `SetupCheckSection.tsx`: what is drawn. It uses the
  Settings page's classes (src/shell/settings.css, models-view.css). The status dot, the command
  line and a failed install's output are app-only styles in src/styles/app.css.

## The Rust half

| File | Job |
| --- | --- |
| `src-tauri/src/setup_check.rs` | The commands. |
| `src-tauri/src/setup_check/status.rs` | Looks at what is installed. Reuses `project_setup::find_pythons` and the `checks` module's `find_python`, `find_ruff` and `find_project_tool`. |
| `src-tauri/src/setup_check/install.rs` | The fixed install plans, and running one. |

| Command | Input | Output |
| --- | --- | --- |
| `setup_check_status` | `{ root }` (or null) | `{ python, environment, pytest, ruff, basedpyright, memoryBytes }`, each `{ state, detail, fix: { action, command } \| null }` |
| `setup_install` | `{ root, action }` | `{ command, ok, output }`; rejects only when there is nothing to install into |
| `setup_open_page` | `{ page: "ollama" \| "python" }` | nothing; opens that fixed address in the browser |

## Depends on

`model_settings` (the handle, `serverInfo`, `pullModel`, the speed test), `ui_kit`
(ProgressBar), and Tauri. Rust: `checks`, `project_setup`.

## Data it owns

One localStorage key, `huginn.setup-check-seen.v1`. Fixes write into the project: its `.venv`,
and packages in it. Get models adds endpoints and role choices to the model settings.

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

`rows.test.ts`, `modelChoices.test.ts`, `localServers.test.ts` and `firstLaunch.test.ts` (UI).
In Rust, the `tests` blocks in `status.rs` and `install.rs`, and `model_pull.rs` (against a fake
Ollama).
