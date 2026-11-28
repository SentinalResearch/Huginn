/**
 * `code_map` module: the call into the Rust half (src-tauri/src/code_map.rs).
 * The only file in this module that talks to Tauri. Used by useCodeMap.ts.
 */
import { invoke } from "@tauri-apps/api/core";
import type { CodeMapReport } from "./types";

/**
 * Reads the project's Python code at `root` and describes how it connects.
 * Side effect: runs the project's Python on a parser for at most 30 seconds (it reads the
 * files, never runs them). Never rejects for code problems; see `note`.
 */
export function buildCodeMap(root: string): Promise<CodeMapReport> {
  return invoke<CodeMapReport>("code_map_build", { root });
}
