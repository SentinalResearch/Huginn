/**
 * `files` module: the calls into the Rust half (src-tauri/src/files.rs).
 *
 * Every Tauri call for files lives in this one file, so the rest of the module reads in
 * plain terms ("list this folder") instead of command names. Each function's name, inputs
 * and outputs match the Rust command with the same name.
 */
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

/** One item in a folder, as Rust's `files::DirEntry` sends it. */
export interface DirEntry {
  /** File or folder name, for example `main.py`. */
  name: string;
  /** Absolute path. Also used as the item's unique id. */
  path: string;
  /** True for folders. */
  isDir: boolean;
}

/**
 * Lists one level of the folder at `path`: folders first, then files, sorted by name.
 * Rejects with a readable message if the folder cannot be read.
 */
export function listDir(path: string): Promise<DirEntry[]> {
  return invoke<DirEntry[]>("list_dir", { path });
}

/** Reads the whole text of a file. Rejects if it is missing or not text (an image, say). */
export function readFile(path: string): Promise<string> {
  return invoke<string>("read_file", { path });
}

/** Saves `contents` to `path`, replacing the file. Side effect: writes to disk. */
export function writeFile(path: string, contents: string): Promise<void> {
  return invoke<void>("write_file", { path, contents });
}

/**
 * Shows the macOS "Open Folder" dialog.
 * Returns the chosen folder's path, or `null` if the person pressed Cancel.
 */
export async function pickFolder(): Promise<string | null> {
  const choice = await open({ directory: true, multiple: false, title: "Open a project folder" });
  // With `multiple: false` the dialog returns one path or null.
  return typeof choice === "string" ? choice : null;
}

/** Creates a folder (and missing parents). Rejects if something already exists there. */
export function createDir(path: string): Promise<void> {
  return invoke<void>("create_dir", { path });
}

/** Renames or moves a file or folder. Rejects rather than replace an existing one. */
export function renamePath(from: string, to: string): Promise<void> {
  return invoke<void>("rename_path", { from, to });
}

/** Moves a file or folder to the macOS Trash, where it can be put back. */
export function trashPath(path: string): Promise<void> {
  return invoke<void>("trash_path", { path });
}

/** Shows a file or folder selected in Finder. */
export function revealInFinder(path: string): Promise<void> {
  return invoke<void>("reveal_in_finder", { path });
}
