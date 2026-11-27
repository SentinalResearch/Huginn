/**
 * `git` module: turns git status into the one-letter markers the file tree shows.
 *
 * Pure functions, no Tauri, so they are tested directly (markers.test.ts).
 * The letters follow the convention people will also see in VS Code and `git status -s`.
 */
import type { ChangeKind, FileStatus } from "./api";

/** The letter shown beside a changed file. */
const LETTER: Record<ChangeKind, string> = {
  new: "U", // "untracked": git does not know this file yet
  modified: "M",
  deleted: "D",
  renamed: "R",
  conflicted: "!",
};

/** Marker shown on a folder that contains at least one changed file. */
export const FOLDER_MARKER = "•";

/**
 * Returns the marker for one tree item: a letter for a changed file, a dot for a folder with
 * changes inside, or "" when nothing changed.
 *
 * `statuses` is the latest result of `gitStatus`. The list is short (only changed files), so
 * a simple scan is fast enough and easier to read than an index.
 */
export function markerFor(path: string, isDir: boolean, statuses: FileStatus[]): string {
  if (isDir) {
    const prefix = path.endsWith("/") ? path : path + "/";
    return statuses.some((s) => s.path.startsWith(prefix)) ? FOLDER_MARKER : "";
  }
  const match = statuses.find((s) => s.path === path);
  return match ? LETTER[match.status] : "";
}
