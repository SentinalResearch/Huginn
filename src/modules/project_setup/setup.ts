/**
 * `project_setup` module: pure helpers for the New project panel's text and choices.
 *
 * The Start screen's New project panel (src/screens/start/NewProjectPanel.tsx) uses these to
 * turn what was detected (Pythons, Conda environments) into menu options, the small hint next
 * to the menu, the "Creates … with a .venv on Python 3.12, and git." line, and the
 * `EnvChoice` sent to `createProject`. No Tauri calls here, so all of it is tested in
 * setup.test.ts.
 */
import type { CondaInfo, EnvChoice, PythonFound } from "./api";

/** The three environment kinds of the segmented control: venv + pip, Conda, Existing. */
export type EnvKind = "venv" | "conda" | "existing";

/** Where new projects go unless the person chooses another folder. */
export const DEFAULT_LOCATION = "~/Projects";

/** The name used in the path preview while the name field is empty (as in the mockup). */
export const PLACEHOLDER_NAME = "untitled";

/** The value of the Conda menu's "make a new env" option. */
export const NEW_CONDA_ENV = "new";

/** The label in front of the menu row, per kind. */
export const ENV_ROW_LABEL: Record<EnvKind, string> = { venv: "Python", conda: "Conda env", existing: "Interpreter" };

/** The words in bold in the "Creates … with a <b>…</b>" line, per kind. */
export const ENV_NOUN: Record<EnvKind, string> = { venv: ".venv", conda: "Conda env", existing: "existing interpreter" };

/** One option of the environment menu. `value` is what `envChoiceFor` reads back. */
export interface EnvOption {
  value: string;
  text: string;
}

/** "/Users/me/Projects" → "~/Projects" (shorter, and it hides the user name). Others unchanged. */
export function tildePath(path: string, home: string): string {
  if (!home || home === "/") return path;
  if (path === home) return "~";
  return path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}

/** "~/Projects" → "/Users/me/Projects". Others unchanged. */
export function expandTilde(path: string, home: string): string {
  if (path === "~") return home;
  return path.startsWith("~/") ? home + path.slice(1) : path;
}

/** Joins a folder and a name with exactly one "/". */
export function joinPath(folder: string, name: string): string {
  return folder.replace(/\/+$/, "") + "/" + name;
}

/** "3.12.4" → "3.12": what people call a Python version. */
export function shortVersion(version: string): string {
  return version.split(".").slice(0, 2).join(".");
}

/**
 * Why a project name cannot be used, or null when it is fine. Mirrors Rust `check_name`, so
 * the panel can say it before asking Rust.
 */
export function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Give the project a name.";
  if (trimmed === "." || trimmed === ".." || trimmed.includes("/")) {
    return `"${trimmed}" cannot be a folder name. Use letters, digits, - or _.`;
  }
  return null;
}

/**
 * The menu options for a kind, built from what was found on this Mac. `newEnvName` is shown in
 * the Conda menu's "new env: …" option (see `condaNameFrom`).
 */
export function envOptions(kind: EnvKind, pythons: PythonFound[], conda: CondaInfo, newEnvName: string): EnvOption[] {
  if (kind === "venv") return pythons.map((python) => ({ value: python.path, text: venvOptionText(python, pythons) }));
  if (kind === "existing") return pythons.map((python) => ({ value: python.path, text: python.label }));
  if (!conda.conda) return [];
  const fresh = { value: NEW_CONDA_ENV, text: `new env: ${newEnvName.trim() || PLACEHOLDER_NAME}` };
  const existing = conda.envs.map((env) => ({ value: env.path, text: env.version ? `${env.name} (${shortVersion(env.version)})` : env.name }));
  return [fresh, ...existing];
}

// A venv option shows just "3.12" like the mockup, unless two Pythons share that version.
function venvOptionText(python: PythonFound, all: PythonFound[]): string {
  const short = shortVersion(python.version);
  const twins = all.filter((other) => shortVersion(other.version) === short).length;
  return twins > 1 ? python.label : short;
}

/** The small grey hint next to the menu: what will happen, or how many were found. */
export function envHint(kind: EnvKind, pythons: PythonFound[], conda: CondaInfo, detecting: boolean): string {
  if (detecting) return "looking…";
  if (kind === "venv") return pythons.length ? "new .venv inside the project" : "no Python 3 found";
  if (kind === "existing") return pythons.length ? `${pythons.length} found` : "no Python 3 found";
  if (!conda.conda) return "Conda not found";
  return `${conda.envs.length} found`;
}

/** The end of the "Creates …" line: " on Python 3.12, and git." or " (base (3.11)), and git." */
export function madeLineTail(kind: EnvKind, optionText: string): string {
  if (!optionText) return ", and a git repository.";
  return kind === "venv" ? ` on Python ${optionText}, and a git repository.` : ` (${optionText}), and a git repository.`;
}

/**
 * The suggested name for a new Conda env: the project name, with characters Conda refuses
 * (spaces, "/", ":" …) turned into "-". "My Habit/Tracker" → "My-Habit-Tracker". Mirrors Rust
 * `check_conda_name`.
 */
export function condaNameFrom(projectName: string): string {
  return projectName
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[.-]+/, "")
    .replace(/-+$/, "");
}

/** Why a Conda env name cannot be used, or null when it is fine (mirrors Rust `check_conda_name`). */
export function condaNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Give the Conda environment a name.";
  if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(trimmed)) return `"${trimmed}" cannot be a Conda environment name. Use letters, digits, - or _.`;
  return null;
}

/**
 * The `EnvChoice` for the chosen kind and menu value, or null when nothing can be chosen.
 * `newEnvName` names a new Conda env (it is made with `conda create -n`, so `conda activate
 * <name>` works in any terminal).
 */
export function envChoiceFor(kind: EnvKind, value: string, conda: CondaInfo, newEnvName = ""): EnvChoice | null {
  if (!value) return null;
  if (kind === "venv") return { kind: "venv", python: value };
  if (kind === "existing") return { kind: "existing", interpreter: value };
  if (value === NEW_CONDA_ENV) return newEnvName.trim() ? { kind: "conda", envName: NEW_CONDA_ENV, newName: newEnvName.trim() } : { kind: "conda", envName: NEW_CONDA_ENV };
  const env = conda.envs.find((candidate) => candidate.path === value);
  return env ? { kind: "conda", envName: env.name, envPath: env.path } : null;
}
