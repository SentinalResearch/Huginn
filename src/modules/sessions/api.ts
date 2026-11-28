/**
 * `sessions` module: the calls into the Rust half (src-tauri/src/sessions.rs).
 * The only file in this module that talks to Tauri.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Totals for a project, as Rust's `sessions::SessionStats` sends them. */
export interface SessionStats {
  sessions: number;
  /** Total time worked, in seconds. */
  totalSeconds: number;
  /** When the latest session started, in seconds since 1970, or null. */
  lastStart: number | null;
}

/** The saved text for `key` in project `root`, or null. */
export function getStateText(root: string, key: string): Promise<string | null> {
  return invoke<string | null>("session_state_get", { root, key });
}

/** Saves `json` under `key` for project `root`. */
export function setStateText(root: string, key: string, json: string): Promise<void> {
  return invoke<void>("session_state_set", { root, key, json });
}

/** "Still working on `root`": extends the current work session or starts one. */
export function touchSession(root: string): Promise<void> {
  return invoke<void>("session_touch", { root });
}

/** Number of sessions and time worked on `root`. */
export function sessionStats(root: string): Promise<SessionStats> {
  return invoke<SessionStats>("session_stats", { root });
}

/** The event Rust sends when the app is about to quit (src-tauri/src/sessions/quit.rs). */
const WILL_QUIT_EVENT = "app-will-quit";

/**
 * Calls `handler` when the app is about to quit. Resolves to a function that stops listening.
 * Outside Tauri (tests, a browser) nothing ever calls it.
 */
export function onAppWillQuit(handler: () => void): Promise<() => void> {
  return listen(WILL_QUIT_EVENT, handler);
}

/** Tells Rust everything is saved, so the app quits now. */
export function readyToQuit(): Promise<void> {
  return invoke<void>("app_ready_to_quit");
}
