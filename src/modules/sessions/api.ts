/**
 * `sessions` module: the calls into the Rust half (src-tauri/src/sessions.rs).
 * The only file in this module that talks to Tauri.
 */
import { invoke } from "@tauri-apps/api/core";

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
