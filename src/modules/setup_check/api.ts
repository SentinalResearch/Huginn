/**
 * `setup_check` module: the calls into the Rust half (src-tauri/src/setup_check.rs).
 *
 * The only file in this module that talks to Tauri. Names and shapes match the Rust commands
 * `setup_check_status`, `setup_install` and `setup_open_page`.
 */
import { invoke } from "@tauri-apps/api/core";

/** "ok" is green, "warn" amber (works partly, or needs a project first), "fail" red. */
export type ItemState = "ok" | "warn" | "fail";

/** The Fix actions Rust allows. The UI cannot ask for any other command. */
export type FixAction = "makeVenv" | "installPytest" | "installRuff" | "installBasedpyright";

/** One row, as Rust's `status::Item` sends it. */
export interface Item {
  state: ItemState;
  /** One plain sentence. */
  detail: string;
  /** The Fix, with the exact command it runs; null when no Fix can help. */
  fix: { action: FixAction; command: string } | null;
}

/** What Rust checks (Rust `status::SetupTools`). */
export interface SetupTools {
  python: Item;
  environment: Item;
  pytest: Item;
  ruff: Item;
  basedpyright: Item;
  /** This Mac's memory in bytes, or null when unknown. */
  memoryBytes: number | null;
}

/** What a Fix did (Rust `install::InstallResult`). */
export interface InstallResult {
  /** The command that ran: the same text the Fix button showed. */
  command: string;
  ok: boolean;
  /** The last part of what the tool printed. */
  output: string;
}

/**
 * Checks the tools for the project at `root` (null when none is open).
 * Side effects: runs each Python's `--version` and `python -c "import pytest"`. Never rejects.
 */
export function setupCheckStatus(root: string | null): Promise<SetupTools> {
  return invoke<SetupTools>("setup_check_status", { root });
}

/**
 * Runs one Fix in the project at `root`. Side effects: makes `.venv` or installs a package
 * (pip or uv download from PyPI), for up to 10 minutes. Rejects with a sentence when there is
 * nothing to install into; a failed install resolves with `ok: false`.
 */
export function setupInstall(root: string, action: FixAction): Promise<InstallResult> {
  return invoke<InstallResult>("setup_install", { root, action });
}

/** Opens Ollama's or Python's download page in the browser. Side effect: opens the browser. */
export function openDownloadPage(page: "ollama" | "python"): Promise<void> {
  return invoke<void>("setup_open_page", { page });
}
