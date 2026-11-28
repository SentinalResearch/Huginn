/**
 * `terminal` module: the calls into the Rust half (src-tauri/src/terminal.rs).
 * The only file in this module that talks to Tauri.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";

/** Event names. Must match `OUTPUT_EVENT` and `EXIT_EVENT` in terminal.rs. */
const OUTPUT_EVENT = "terminal-output";
const EXIT_EVENT = "terminal-exit";

/** A chunk of shell output, as Rust's `terminal::OutputChunk` sends it. */
interface OutputChunk {
  id: number;
  data: string;
}

/** Starts a shell in folder `cwd`, sized `cols` by `rows` characters. Resolves to its id. */
export function openTerminal(cwd: string, cols: number, rows: number): Promise<number> {
  return invoke<number>("terminal_open", { cwd, cols, rows });
}

/** Sends typed keys or pasted text to terminal `id`. */
export function writeToTerminal(id: number, data: string): Promise<void> {
  return invoke<void>("terminal_write", { id, data });
}

/** Tells terminal `id` its new size in characters. */
export function resizeTerminal(id: number, cols: number, rows: number): Promise<void> {
  return invoke<void>("terminal_resize", { id, cols, rows });
}

/** The name of the shell new terminals start, e.g. "zsh", for the panel's session label. */
export function shellName(): Promise<string> {
  return invoke<string>("terminal_shell_name");
}

/** Stops terminal `id`'s shell. Safe to call twice. */
export function closeTerminal(id: number): Promise<void> {
  return invoke<void>("terminal_close", { id });
}

/**
 * Calls `onData` with everything terminal `id` prints, and `onExit` once when its shell ends.
 * Resolves to a function that stops listening.
 */
export async function onTerminalOutput(
  id: number,
  onData: (data: string) => void,
  onExit: () => void,
): Promise<UnlistenFn> {
  // Every terminal's output arrives on the same event, so keep only this terminal's chunks.
  const stopOutput = await listen<OutputChunk>(OUTPUT_EVENT, (event) => {
    if (event.payload.id === id) onData(event.payload.data);
  });
  const stopExit = await listen<number>(EXIT_EVENT, (event) => {
    if (event.payload === id) onExit();
  });
  return () => {
    stopOutput();
    stopExit();
  };
}
