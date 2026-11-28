/**
 * Code screen: checks the path typed in the Files panel's "New file" box.
 *
 * Pure function, tested in newFilePath.test.ts. The person types a path relative to the project,
 * e.g. "utils/helpers.py"; missing folders are created when the file is written (write_file).
 */

/** The result of checking a typed path: the clean relative path, or a reason it can't be used. */
export type NewFilePathResult = { ok: true; path: string } | { ok: false; reason: string };

/**
 * Cleans and checks a typed path. Refuses empty names, absolute paths, ".." (which would leave
 * the project folder) and a trailing "/" (that names a folder, not a file).
 */
export function checkNewFilePath(typed: string): NewFilePathResult {
  const path = typed.trim().replace(/^\.\/+/, "").replace(/\/{2,}/g, "/");
  if (!path) return { ok: false, reason: "Type a file name, like helpers.py or utils/helpers.py." };
  if (path.startsWith("/") || path.startsWith("~")) return { ok: false, reason: "Use a path inside the project, like utils/helpers.py." };
  if (path.split("/").includes("..")) return { ok: false, reason: "The file must stay inside the project folder." };
  if (path.endsWith("/")) return { ok: false, reason: "That names a folder. Add a file name after the /." };
  return { ok: true, path };
}
