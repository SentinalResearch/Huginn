/**
 * `files` module: small helpers for file paths.
 *
 * Pure functions with no Tauri calls, so they are easy to test (see paths.test.ts).
 * macOS paths always use "/" as the separator, which is all the MVP targets.
 */

/** The last part of a path: `/Users/me/project/main.py` gives `main.py`. */
export function baseName(path: string): string {
  const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
  return trimmed.slice(trimmed.lastIndexOf("/") + 1);
}

/**
 * True when `path` is `folder` itself or anything inside it.
 * Used to tell whether a folder contains a changed file.
 * The trailing "/" check stops `/a/src` from matching `/a/src-old/x.py`.
 */
export function isInside(path: string, folder: string): boolean {
  const prefix = folder.endsWith("/") ? folder : folder + "/";
  return path === folder || path.startsWith(prefix);
}

/**
 * Folders that hold tools' files, not the person's code. The tree shows them greyed out
 * (mockup: `.ign` on `.venv`) and does not open them; quick open never searches them.
 */
const IGNORED_FOLDERS = new Set([".venv", "venv", "__pycache__", "node_modules", ".pytest_cache", ".ruff_cache", ".mypy_cache"]);

/** Names never shown at all: git's own folder and macOS's folder settings file. */
const HIDDEN_NAMES = new Set([".git", ".DS_Store"]);

/** True for a folder name the tree greys out and quick open skips, such as `.venv`. */
export function isIgnoredFolder(name: string): boolean {
  return IGNORED_FOLDERS.has(name);
}

/** True for a name the tree and quick open leave out entirely, such as `.git`. */
export function isHiddenName(name: string): boolean {
  return HIDDEN_NAMES.has(name);
}

/**
 * `path` relative to `root`, for labels like "tests/test_habits.py".
 * Returns `path` unchanged when it is not inside `root`.
 */
export function relativePath(path: string, root: string): string {
  const prefix = root.endsWith("/") ? root : root + "/";
  return path.startsWith(prefix) ? path.slice(prefix.length) : path;
}
