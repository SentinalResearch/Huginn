# project_setup

Creates a new project folder that is ready to code in: git, a Python environment, and a small
config file saying which interpreter to use. Also finds the Pythons and Conda environments on
this Mac, so the person picks a real one.

## Why it exists

The Start screen's "New project" panel promises "Creates ~/Projects/name with a .venv on Python
3.12, and git." This module keeps that promise. Recording the interpreter in the project means
running code, tests and the terminal can all use the same Python without guessing.

## Public interface

From `src/modules/project_setup` (index.ts):

| Name | What it does |
| --- | --- |
| `detectPythons()` | Python 3 interpreters found on this Mac, newest first. |
| `detectCondaEnvs()` | `{ conda, envs }`; `conda` is null when Conda is not installed. |
| `createProject(parent, name, env)` | Makes `<parent>/<name>`; resolves to its absolute path. |
| `projectConfig(root)` | A project's `.learneditor.json`, or null when it has none. |
| `homeFolder()`, `chooseLocation(startAt?)` | The home folder; the "Where should it live?" folder dialog. |
| `envOptions`, `envHint`, `madeLineTail`, `envChoiceFor`, `nameProblem` | Pure text and choices for the New project panel. |
| `tildePath`, `expandTilde`, `joinPath`, `shortVersion` | Small path and version helpers. |

## The two halves

- **Rust** (`src-tauri/src/project_setup.rs`): the commands. Detection is in
  `project_setup/detect.rs`, creation in `project_setup/create.rs`. Processes are started with
  `std::process::Command`; `git init` uses the `git2` crate.
- **UI** (this folder): `api.ts` wraps the commands (the only file here that talks to Tauri);
  `setup.ts` holds the pure helpers.

| Command | Input | Output |
| --- | --- | --- |
| `detect_pythons` | none | `PythonFound[]` = `{ path, version, label }` |
| `detect_conda_envs` | none | `{ conda: string \| null, envs: { name, path, version \| null }[] }` |
| `create_project` | `{ parent, name, env }` | absolute project path |
| `project_config` | `{ root }` | `ProjectConfig` or null |

`env` is one of:

- `{ kind: "venv", python: "/opt/homebrew/bin/python3.13" }`: runs `<python> -m venv .venv`.
- `{ kind: "conda", envName: "new", newName: "habit-tracker", python?: "3.12" }`: runs
  `conda create -y -n habit-tracker python[=3.12]`, a named env in Conda's own envs folder, so
  `conda activate habit-tracker` works in any terminal. The panel suggests the project name
  (`condaNameFrom`) and the person can change it; a name an env already has is refused. If a
  later step fails, the env is left in place (it is outside the project folder).
- `{ kind: "conda", envName: "new", python?: "3.12" }` (no `newName`): runs `conda create -y -p <root>/.conda python[=3.12]`.
  Conda downloads packages from the person's own configured channels.
- `{ kind: "conda", envName: "data", envPath: "/Users/me/miniconda3/envs/data" }`: uses that env; no folder is made.
- `{ kind: "existing", interpreter: "/usr/bin/python3" }`: uses it as is; no folder is made.

Where Pythons are looked for: `/opt/homebrew/bin`, `/usr/local/bin`, every folder on PATH
(`python3` and `python3.N`), `~/.pyenv/versions/*/bin/python`, and `/usr/bin/python3` (only when
Apple's developer tools are installed, since otherwise running it opens an install dialog).
Duplicates (one program under two names) are listed once. An app opened from the Dock has a
short PATH, which is why the fixed folders matter.

`create_project` refuses a folder that exists and is not empty, and on any failure removes what
it made, so the person can fix the problem and press Continue again.

## Data it owns

Three things in each new project folder:

- the environment folder: `.venv/` or `.conda/` (none for an existing env or interpreter),
- `.gitignore`: `.venv/`, `.conda/`, `__pycache__/`, `.DS_Store`,
- `.learneditor.json`, the project config:

```json
{
  "version": 1,
  "python": "/Users/me/Projects/habit-tracker/.venv/bin/python",
  "pythonVersion": "3.13.1",
  "env": {
    "kind": "venv",
    "path": "/Users/me/Projects/habit-tracker/.venv",
    "basePython": "/opt/homebrew/bin/python3.13"
  }
}
```

`python` is always the absolute interpreter to run code and tests with. `env.kind` is `venv`,
`conda` or `existing`; `env.path` is the venv or Conda prefix (absent for `existing`);
`env.name` is set for an existing Conda env; `pythonVersion` is absent if it could not be read.

## Depends on

Tauri (`@tauri-apps/api` for `invoke` and `homeDir`, `@tauri-apps/plugin-dialog` for the folder
dialog). No other module.

## Example

```ts
import { createProject, detectPythons, projectConfig } from "../../modules/project_setup";

const [newest] = await detectPythons();
const root = await createProject("~/Projects", "habit-tracker", { kind: "venv", python: newest.path });
const config = await projectConfig(root); // config.python ends with ".venv/bin/python"
```

## Tests

`setup.test.ts` (UI) and the `tests` blocks in `project_setup/detect.rs` and
`project_setup/create.rs` (Rust; one test makes a real venv when a Python is installed).
