/**
 * `git` module: the calls into the Rust half (src-tauri/src/git.rs).
 * The only file in this module that talks to Tauri.
 */
import { invoke } from "@tauri-apps/api/core";

/** The kinds of change git can report, as Rust's `git::status_label` names them. */
export type ChangeKind = "new" | "modified" | "deleted" | "renamed" | "conflicted";

/** One changed file, as Rust's `git::FileStatus` sends it. */
export interface FileStatus {
  /** Absolute path, matching the file tree's paths. */
  path: string;
  status: ChangeKind;
}

/**
 * Lists the files in `root` that differ from the last commit.
 * Resolves to an empty list when `root` is not a git repository.
 */
export function gitStatus(root: string): Promise<FileStatus[]> {
  return invoke<FileStatus[]>("git_status", { root });
}

/** The current branch name, or null when there is none (no repo, no commits, or detached). */
export function gitBranch(root: string): Promise<string | null> {
  return invoke<string | null>("git_branch", { root });
}
