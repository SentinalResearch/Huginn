/**
 * Code screen: which Python runs the person's files, and the label for it in the tab row
 * ("Python 3.12 (.venv)" in the mockup's `#sbar`).
 *
 * Pure functions, tested in pythonEnv.test.ts. usePythonEnv.ts reads the files and calls these.
 *
 * Where the answer comes from, in order:
 * 1. `.learneditor.json` in the project, written by the Start screen's project setup and read
 *    with project_setup's `projectConfig`: `python` (absolute interpreter), `pythonVersion`,
 *    and `env` ({ kind, path?, name? }).
 * 2. A `.venv` folder in the project (its `pyvenv.cfg` says the version).
 * 3. Otherwise the Mac's `python3`.
 */
import type { ProjectConfig } from "../../modules/project_setup";
import { shellQuote } from "../../modules/terminal";

/** What we know about the project's Python. */
export interface PythonEnv {
  /** The program to run files with: an absolute path, or "python3" to use the shell's. */
  interpreter: string;
  /** Tab row label, e.g. "Python 3.12 (.venv)" or "Python 3". */
  label: string;
  /**
   * The command a new terminal types first so the project's environment is active, as the
   * person would type it: `source .venv/bin/activate` or `conda activate ai_env`. Null when there
   * is no environment to activate (an existing interpreter, or the Mac's python3).
   */
  activate: string | null;
}

/**
 * The environment folder an interpreter lives in: ".../.venv/bin/python3" gives ".../.venv".
 * Returns null for a bare command like "python3" or a path not inside a `bin` folder.
 */
export function envFolderOf(interpreter: string): string | null {
  const match = /^(.*)\/bin\/[^/]+$/.exec(interpreter);
  return match ? match[1] : null;
}

/**
 * The Python version from a venv's `pyvenv.cfg`, as "major.minor" ("3.12"), or null.
 * venv writes `version = 3.12.4`; uv writes `version_info = 3.12.4`.
 */
export function pyvenvVersion(cfgText: string | null): string | null {
  if (!cfgText) return null;
  const match = /^\s*version(?:_info)?\s*=\s*(\d+)\.(\d+)/m.exec(cfgText);
  return match ? `${match[1]}.${match[2]}` : null;
}

/** Keeps "major.minor" of a version like "3.12.4"; leaves other text as it is. */
function shortVersion(version: string): string {
  const match = /^(\d+)\.(\d+)/.exec(version);
  return match ? `${match[1]}.${match[2]}` : version;
}

/** How to name an environment folder in the label: relative inside the project, else its own name. */
function envDisplayName(envFolder: string, root: string): string {
  const prefix = root.endsWith("/") ? root : root + "/";
  if (envFolder.startsWith(prefix)) return envFolder.slice(prefix.length);
  return envFolder.slice(envFolder.lastIndexOf("/") + 1);
}

/** "Python 3.12 (.venv)", "Python 3.12", "Python (.venv)" or "Python 3". */
export function pythonLabel(version: string | null, envName: string | null): string {
  const base = version ? `Python ${shortVersion(version)}` : envName ? "Python" : "Python 3";
  return envName ? `${base} (${envName})` : base;
}

/** What the caller read (null for things that do not exist). */
export interface PythonEnvSources {
  root: string;
  /** The project's `.learneditor.json`, or null when it has none. */
  config: ProjectConfig | null;
  /** `pyvenv.cfg` of the configured environment, or of `.venv` when none is configured. */
  pyvenvText: string | null;
}

/** The environment folder of a config: `env.path` when given, else around the interpreter. */
function configEnvFolder(config: ProjectConfig): string | null {
  return config.env?.path ?? envFolderOf(config.python);
}

/**
 * Decides the interpreter and label from what was read. See the file header for the order.
 * A Conda env is named by its env name; a venv by its folder. No errors, no side effects.
 */
export function describePythonEnv({ root, config, pyvenvText }: PythonEnvSources): PythonEnv {
  if (config?.python) {
    const folder = configEnvFolder(config);
    const name = config.env?.name ?? (folder ? envDisplayName(folder, root) : null);
    const label = pythonLabel(config.pythonVersion ?? pyvenvVersion(pyvenvText), name);
    return { interpreter: config.python, label, activate: activationCommand(config, folder, root) };
  }
  if (pyvenvText !== null) {
    const venv = `${root.replace(/\/+$/, "")}/.venv`;
    return { interpreter: `${venv}/bin/python`, label: pythonLabel(pyvenvVersion(pyvenvText), ".venv"), activate: "source .venv/bin/activate" };
  }
  return { interpreter: "python3", label: pythonLabel(null, null), activate: null };
}

/**
 * The terminal's first command for a configured environment (see `PythonEnv.activate`).
 * A venv is activated with its own script, written relative to the project when it is inside it
 * (the terminal starts in the project folder). A Conda env is activated by name when it has one,
 * else by folder; this needs Conda's shell setup (`conda init`), as in any terminal.
 */
export function activationCommand(config: ProjectConfig, folder: string | null, root: string): string | null {
  const kind = config.env?.kind;
  if (kind === "conda") {
    const target = config.env?.name ?? folder;
    return target ? `conda activate ${quoteIfNeeded(target)}` : null;
  }
  if (kind === "venv" && folder) {
    const place = isInside(folder, root) ? envDisplayName(folder, root) : folder;
    return `source ${quoteIfNeeded(place)}/bin/activate`;
  }
  return null;
}

// True when `folder` is inside the project `root`.
function isInside(folder: string, root: string): boolean {
  return folder.startsWith(root.endsWith("/") ? root : root + "/");
}

// Plain names and paths stay readable; anything with spaces or symbols is quoted for the shell.
function quoteIfNeeded(text: string): string {
  return /^[A-Za-z0-9_./~-]+$/.test(text) ? text : shellQuote(text);
}

/**
 * Where to look for `pyvenv.cfg`: in the configured environment's folder, or the project's
 * `.venv`. Returns null when the configured interpreter is not in an environment.
 */
export function pyvenvPathFor(root: string, config: ProjectConfig | null): string | null {
  if (!config?.python) return `${root.replace(/\/+$/, "")}/.venv/pyvenv.cfg`;
  const folder = configEnvFolder(config);
  return folder ? `${folder}/pyvenv.cfg` : null;
}
