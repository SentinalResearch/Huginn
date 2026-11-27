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
