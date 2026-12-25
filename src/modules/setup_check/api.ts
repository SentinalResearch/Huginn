/**
 * `setup_check` module: the calls into the Rust half (src-tauri/src/setup_check.rs).
 *
 * The only file in this module that talks to Tauri. Names and shapes match the Rust commands
 * `setup_check_status`, `setup_install` and `setup_open_page`.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** "ok" is green, "warn" amber (works partly, or needs a project first), "fail" red. */
export type ItemState = "ok" | "warn" | "fail";

/**
 * The Fix actions Rust allows. The UI cannot ask for any other command.
 * - "installBasedpyrightTools": into Huginn's own tools environment
 *   (~/Library/Application Support/Huginn/tools), when there is no uv and no project environment.
 * - "installDebugpy": for stepping through code (debugger module), into Huginn's own folder.
 * - "installCommandLineTools": `xcode-select --install`, Apple's installer, which brings Python 3.
 */
export type FixAction = "makeVenv" | "installPytest" | "installRuff" | "installBasedpyright" | "installBasedpyrightTools" | "installDebugpy" | "installCommandLineTools" | "brewInstallPython" | "uvInstallPython";

/** One row, as Rust's `status::Item` sends it. */
export interface Item {
  state: ItemState;
  /** One plain sentence. */
  detail: string;
  /** The Fix, with the exact command it runs; null when no Fix can help. */
  fix: { action: FixAction; command: string } | null;
}

/** The newest Python 3 found (Rust `status::FoundPython`). */
export interface FoundPython {
  /** Absolute path, e.g. "/opt/homebrew/bin/python3.13". */
  path: string;
  /** "3.13.1". */
  version: string;
}

/** Which helper tools this Mac has (Rust `status::Managers`): each program's path, or null. */
export interface Managers {
  uv: string | null;
  conda: string | null;
  brew: string | null;
  /** One sentence; with none of them it says Python's own venv and pip are enough. */
  detail: string;
}

/** What Rust checks (Rust `status::SetupTools`). */
export interface SetupTools {
  python: Item;
  /** The newest Python's path and version, or null when there is no Python 3. */
  pythonFound: FoundPython | null;
  /** Ways to install Python, each with its exact command; empty when there is one. */
  pythonFixes: { action: FixAction; command: string }[];
  /** uv, Conda and Homebrew, for the `tools = detect(...)` line. */
  managers: Managers;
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
 * Runs one Fix for the project at `root` (null when none is open: then only the actions that
 * need no project work). Side effects: makes an environment, installs a package (pip or uv
 * download from PyPI) for up to 10 minutes per command, or opens Apple's installer. Rejects with
 * a sentence when there is nothing to install into; `onLine` hears each line while it runs; a failed install resolves with `ok: false`.
 */
export async function setupInstall(root: string | null, action: FixAction, onLine?: (line: string) => void): Promise<InstallResult> {
  if (!onLine) return invoke<InstallResult>("setup_install", { root, action, requestId: null });
  const requestId = crypto.randomUUID();
  let sawLast = () => undefined as void;
  const last = new Promise<void>((resolve) => (sawLast = resolve));
  // Listen before starting, so no early line is missed.
  const stopListening = await listen<InstallEvent>(INSTALL_EVENT, ({ payload }) => {
    if (payload.requestId !== requestId) return;
    if (payload.kind === "line") onLine(payload.text);
    else sawLast();
  });
  try {
    const result = await invoke<InstallResult>("setup_install", { root, action, requestId });
    // The result can overtake the last lines. Wait for the closing event, but never forever.
    await Promise.race([last, new Promise((resolve) => setTimeout(resolve, LAST_LINES_MS))]);
    return result;
  } finally {
    stopListening();
  }
}

/** Must match `INSTALL_EVENT` in setup_check.rs. */
const INSTALL_EVENT = "setup-install";
/** How long to wait for an install's closing event after its result, in ms. */
const LAST_LINES_MS = 1000;

/** What an install sends while it runs (Rust `InstallEvent`): each line, then one "done". */
type InstallEvent = { kind: "line"; requestId: string; text: string } | { kind: "done"; requestId: string; ok: boolean; output: string };

/** Opens Ollama's or Python's download page in the browser. Side effect: opens the browser. */
export function openDownloadPage(page: "ollama" | "python"): Promise<void> {
  return invoke<void>("setup_open_page", { page });
}
