/**
 * `language_server` module: the calls into the Rust half (src-tauri/src/language_server.rs).
 *
 * Every Tauri call and event of this module lives in this one file. Each function's name,
 * inputs and outputs match the Rust command with the same name.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";

/** What starting the server answered (Rust's `StartResult`). */
export interface StartResult {
  /** The server's id, carried by its events; null when it could not start (see `note`). */
  id: number | null;
  /** The project's Python, for the server's settings. */
  python: string;
  /** Why there is no server (basedpyright not installed, failed to start), or null. */
  note: string | null;
}

/**
 * Starts basedpyright for the project at `root`, stopping any server started before.
 * Never rejects for a missing program: the result's `note` says how to install it.
 * Side effect: starts a process in Rust.
 */
export function startServer(root: string): Promise<StartResult> {
  return invoke<StartResult>("language_server_start", { root });
}

/** Sends one LSP message (JSON text) to server `id`. Rejects when that server is not running. */
export function sendToServer(id: number, json: string): Promise<void> {
  return invoke<void>("language_server_send", { id, json });
}

/** Stops server `id`, if it is still the one running. Side effect: ends the process. */
export function stopServer(id: number): Promise<void> {
  return invoke<void>("language_server_stop", { id });
}

/** Calls `handler(id, json)` for each message any server sends. Resolves to a function that stops listening. */
export function onServerMessage(handler: (id: number, json: string) => void): Promise<UnlistenFn> {
  return listen<{ id: number; json: string }>("language-server-message", (event) => handler(event.payload.id, event.payload.json));
}

/** Calls `handler(id)` when a server's output ends (it exited or was stopped). */
export function onServerExit(handler: (id: number) => void): Promise<UnlistenFn> {
  return listen<number>("language-server-exit", (event) => handler(event.payload));
}
