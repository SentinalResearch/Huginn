/**
 * `files` module: lists every file in a project, for quick open (⌘P).
 *
 * Walks the folder with `listDir`, one level at a time (files before sub-folders), skipping git's folder and tool folders
 * (.venv, __pycache__, node_modules…; see paths.ts). Learner projects are small, so a plain
 * walk on each open is fast and always up to date. Limits keep a huge folder from hanging it.
 */
import { DirEntry, listDir } from "./api";
import { isHiddenName, isIgnoredFolder } from "./paths";

/** Stop after this many files; quick open only shows the best few anyway. */
const MAX_FILES = 5000;
/** Do not go deeper than this many folders. */
const MAX_DEPTH = 12;

/**
 * Every file under `root` (absolute paths, in folder order). Folders that cannot be read are
 * skipped rather than failing the whole list. Side effect: reads the disk through Tauri.
 */
export async function listAllFiles(root: string): Promise<DirEntry[]> {
  const found: DirEntry[] = [];
  await walk(root, 0, found);
  return found;
}

/** Adds the files of one folder to `found`, then walks its sub-folders. */
async function walk(folder: string, depth: number, found: DirEntry[]): Promise<void> {
  if (depth > MAX_DEPTH || found.length >= MAX_FILES) return;
  let entries: DirEntry[];
  try {
    entries = await listDir(folder);
  } catch {
    return; // Unreadable folder (permissions, removed meanwhile): leave it out.
  }
  const visible = entries.filter((entry) => !isHiddenName(entry.name));
  // Files of this folder first, then sub-folders, so top-level files lead the list.
  for (const entry of visible) if (!entry.isDir && found.length < MAX_FILES) found.push(entry);
  for (const entry of visible) if (entry.isDir && !isIgnoredFolder(entry.name)) await walk(entry.path, depth + 1, found);
}
