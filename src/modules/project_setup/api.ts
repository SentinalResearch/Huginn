/**
 * `project_setup` module: the calls into the Rust half (src-tauri/src/project_setup.rs).
 *
 * Every Tauri call for project setup lives in this one file. Each function's name, inputs and
 * outputs match the Rust command with the same name. The Start screen's New project panel uses
 * them; other features read the interpreter with `projectConfig`.
 */
import { invoke } from "@tauri-apps/api/core";
import { homeDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";

/** One Python 3 found on this Mac (Rust `detect::PythonFound`). */
export interface PythonFound {
  /** Absolute path to run, e.g. "/opt/homebrew/bin/python3.13". */
  path: string;
  /** Full version, e.g. "3.13.1". */
  version: string;
  /** Path and version for the menu, e.g. "~/.pyenv/versions/3.12.4/bin/python (3.12.4)". */
  label: string;
}

/** One Conda environment (Rust `detect::CondaEnv`). */
export interface CondaEnv {
  /** "base" for the root environment, else its folder name. */
  name: string;
  /** Absolute path of the environment. */
  path: string;
  /** Its Python version, or null when it has no Python. */
  version: string | null;
}

/** Conda on this Mac (Rust `detect::CondaInfo`). `conda` is null when it is not installed. */
export interface CondaInfo {
  conda: string | null;
  envs: CondaEnv[];
}

/** The environment to create (Rust `create::EnvChoice`). */
export type EnvChoice =
  | { kind: "venv"; python: string }
  | { kind: "conda"; envName: "new" | string; envPath?: string; python?: string; newName?: string }
  | { kind: "existing"; interpreter: string };

/**
 * `.learneditor.json` in a project folder (Rust `create::ProjectConfig`). `python` is the
 * absolute interpreter path to use for running code and tests.
 */
export interface ProjectConfig {
  version: number;
  python: string;
  pythonVersion?: string;
  env: { kind: "venv" | "conda" | "existing"; path?: string; name?: string; basePython?: string };
}

/** Lists Python 3 interpreters, newest first. Side effect: runs each one's `--version`. */
export function detectPythons(): Promise<PythonFound[]> {
  return invoke<PythonFound[]>("detect_pythons");
}

/** Lists Conda environments; `conda: null` when Conda is not installed. Side effect: runs conda. */
export function detectCondaEnvs(): Promise<CondaInfo> {
  return invoke<CondaInfo>("detect_conda_envs");
}

/**
 * Creates `<parent>/<name>` with git, the environment, `.gitignore` and `.learneditor.json`.
 * Resolves to the absolute project path. Rejects with a readable sentence (for example the
 * folder exists and is not empty); on failure nothing is left behind.
 * Side effects: writes to disk; runs `python -m venv` or `conda create`. Can take a while.
 */
export function createProject(parent: string, name: string, env: EnvChoice): Promise<string> {
  return invoke<string>("create_project", { parent, name, env });
}

/** Reads a project's `.learneditor.json`, or null when it has none. Rejects if it is broken. */
export function projectConfig(root: string): Promise<ProjectConfig | null> {
  return invoke<ProjectConfig | null>("project_config", { root });
}

/** The person's home folder, e.g. "/Users/me", without a trailing slash. */
export async function homeFolder(): Promise<string> {
  return (await homeDir()).replace(/\/+$/, "");
}

/** Shows the macOS folder dialog to pick where a new project lives. Null on Cancel. */
export async function chooseLocation(startAt?: string): Promise<string | null> {
  const choice = await open({ directory: true, multiple: false, defaultPath: startAt, title: "Where should the project live?" });
  return typeof choice === "string" ? choice : null;
}
