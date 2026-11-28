/**
 * `files` module: checks a name typed into the file tree (new file, new folder, rename).
 *
 * Pure function, tested in newName.test.ts. The name is relative to the folder it is typed in;
 * like Zed, "utils/helpers.py" creates the folder too (write_file and create_dir make parents).
 */

/** The result of checking a typed path: the clean relative path, or a reason it can't be used. */
export type NewFilePathResult = { ok: true; path: string } | { ok: false; reason: string };

/**
 * Cleans and checks a typed path. Refuses empty names, absolute paths, ".." (which would leave
 * the project folder) and a trailing "/" (that names a folder, not a file).
 */
export function checkNewFilePath(typed: string): NewFilePathResult {
  const path = typed.trim().replace(/^\.\/+/, "").replace(/\/{2,}/g, "/");
  if (!path) return { ok: false, reason: "Type a name, like helpers.py or utils/helpers.py." };
  if (path.startsWith("/") || path.startsWith("~")) return { ok: false, reason: "Use a name inside this folder, like utils/helpers.py." };
  if (path.split("/").includes("..")) return { ok: false, reason: "The file must stay inside the project folder." };
  if (path.endsWith("/")) return { ok: false, reason: "That names a folder. Add a file name after the /." };
  return { ok: true, path };
}
