/**
 * `debugger` module: the calls into the Rust half (src-tauri/src/debugger.rs). Every Tauri call
 * and event of this module is in this file; names, inputs and outputs match the Rust commands.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";

/** Everything needed to start stepping through a file (Rust's `Preparation`). */
export interface Preparation {
  /** The project's Python, as a full path. */
  python: string;
  /** The script that runs a program under debugpy, or null when debugpy is not installed for this Python yet. */
  starter: string | null;
  /** A port nothing uses now. */
  port: number;
  /** The first line that does something (1-based), where the program pauses first. */
  firstLine: number;
}

/** Gets ready to step through `path`. Runs Python once to read (not run) the file. Rejects with a sentence. */
export function prepare(root: string, path: string): Promise<Preparation> {
  return invoke<Preparation>("debugger_prepare", { root, path });
}

/** One line of a file in plain words (an entry of debugger_explain.py's answer). */
export interface ExplainedLine {
  /** The line's code. */
  code: string;
  /** What it does, with code in `backticks`. */
  says: string;
  /** The person's own functions it calls, which stepping can go into. */
  goes_into: string[];
}

/** What each line of `path` does, by line number. Runs Python once to read (not run) the file. Rejects when it can't be read. */
export function explain(root: string, path: string): Promise<Record<string, ExplainedLine>> {
  return invoke<Record<string, ExplainedLine>>("debugger_explain", { root, path });
}

/** Connects to the debugpy starting on `port` (waits up to 20 s) and gives the connection's id. Rejects with a sentence. */
export function connect(port: number): Promise<number> {
  return invoke<number>("debugger_connect", { port });
}

/** Sends one message (JSON text) on connection `id`. Rejects when it has ended. */
export function send(id: number, json: string): Promise<void> {
  return invoke<void>("debugger_send", { id, json });
}

/** Hangs up connection `id`. Fine when it has ended already. */
export function close(id: number): Promise<void> {
  return invoke<void>("debugger_close", { id });
}

/** Calls `handler(id, json)` for each message debugpy sends. Resolves to a function that stops listening. */
export function onMessage(handler: (id: number, json: string) => void): Promise<UnlistenFn> {
  return listen<{ id: number; json: string }>("debugger-message", ({ payload }) => handler(payload.id, payload.json));
}

/** Calls `handler(id)` when a connection ends. */
export function onExit(handler: (id: number) => void): Promise<UnlistenFn> {
  return listen<number>("debugger-exit", ({ payload }) => handler(payload));
}
