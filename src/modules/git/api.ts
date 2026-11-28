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

/** One file changed since the last commit, as Rust's `git::changes::FileChange` sends it. */
export interface FileChange {
  /** Path relative to the project, e.g. "tests/test_habits.py". */
  path: string;
  /** For a rename, where the file was before; otherwise null. */
  oldPath: string | null;
  /** "M" modified, "A" added (new), "D" deleted, "R" renamed. */
  kind: "M" | "A" | "D" | "R";
  /** Lines added and removed. */
  added: number;
  removed: number;
  /** Unified diff text, capped at 16 KB; "" for binary files. */
  diff: string;
  binary: boolean;
}

/**
 * Lists what changed since the last commit (new files included, ignored files not), with a
 * diff per file. Resolves to an empty list when `root` is not a git repository.
 */
export function gitChanges(root: string): Promise<FileChange[]> {
  return invoke<FileChange[]>("git_changes", { root });
}

/**
 * Commits exactly the files at `paths` (relative, as `gitChanges` lists them) with `message`,
 * on the current branch. Resolves to the new commit's short hash. Never pushes.
 * Rejects with a readable reason (empty message, no files, not a repository, git error).
 */
export function gitCommit(root: string, paths: string[], message: string): Promise<string> {
  return invoke<string>("git_commit", { root, paths, message });
}

/**
 * The text of `path` as it is in the last commit, or null when it is not there (no repository,
 * no commit yet, a new, binary or very large file). `path` may be absolute inside `root`.
 * Read-only; used by the Code screen for the gutter's changed-line marks.
 */
export function gitHeadText(root: string, path: string): Promise<string | null> {
  return invoke<string | null>("git_head_text", { root, path });
}

/** How many commits the current branch is ahead of its upstream (as last fetched); 0 when there is none. */
export function gitAhead(root: string): Promise<number> {
  return invoke<number>("git_ahead", { root });
}

/** The current branch name, or null when there is none (no repo, no commits, or detached). */
export function gitBranch(root: string): Promise<string | null> {
  return invoke<string | null>("git_branch", { root });
}

/** What `gitEnsureRepo` found or did, as Rust's `git::ensure::EnsureResult` sends it. */
export interface EnsureResult {
  status: "existing" | "created" | "parent" | "skipped";
  /** A short sentence for the person, or "". */
  note: string;
}

/**
 * Makes sure the project at `root` uses git: starts a repository (branch main, plus the usual
 * `.gitignore` lines) when there is none. Never inside another repository, never in the home
 * folder. Never commits. Side effect: may create `.git` and update `.gitignore`.
 */
export function gitEnsureRepo(root: string): Promise<EnsureResult> {
  return invoke<EnsureResult>("git_ensure_repo", { root });
}
