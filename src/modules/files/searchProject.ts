/**
 * `files` module: searches every file of a project for some text, for Find in files (⌘⇧F).
 *
 * Lists the files the same way quick open does (allFiles.ts: no `.git`, no tool folders such as
 * `.venv`), reads each one, and matches it with findText.ts. Learner projects are small, so a
 * plain read of every file is fast and needs no index; the limits below keep a big folder from
 * hanging the window. Files that are not text (images) fail to read and are skipped.
 *
 * Open tabs may hold unsaved edits, so the caller passes `textOf`: when it has text for a path,
 * that text is searched instead of the disk copy. Used by FindInFiles.tsx.
 */
import { readFile } from "./api";
import { listAllFiles } from "./allFiles";
import { TextMatch, findMatches } from "./findText";

/** The matches in one file. */
export interface FileMatches {
  /** Absolute path. */
  path: string;
  matches: TextMatch[];
}

/** What a project search found. */
export interface ProjectSearch {
  files: FileMatches[];
  /** Matches listed in all files. */
  total: number;
  /** True when the search stopped at `MAX_MATCHES`, so more matches exist than are listed. */
  cut: boolean;
}

/** Stop listing after this many matches in all; nobody reads further, and the list stays quick. */
export const MAX_MATCHES = 2000;
/** Files longer than this (in characters, about 1 MB) are data or generated code: skipped. */
const MAX_FILE_CHARS = 1_000_000;
/** Files read at the same time. Enough to hide the per-call delay, few enough to stay gentle. */
const READS_AT_ONCE = 16;

/**
 * Finds `pattern` (from `buildPattern`) in every file under `root`. `textOf(path)` returns an
 * open tab's current text, or null to read the disk. Files come in the order quick open lists
 * them (top-level files first). Side effect: reads the disk through Tauri; never writes.
 */
export async function searchProject(root: string, pattern: RegExp, textOf: (path: string) => string | null): Promise<ProjectSearch> {
  const paths = (await listAllFiles(root)).filter((entry) => !entry.isDir).map((entry) => entry.path);
  const texts = await readAll(paths, textOf);
  const files: FileMatches[] = [];
  let total = 0;
  for (let index = 0; index < paths.length && total < MAX_MATCHES; index++) {
    const text = texts[index];
    if (text === null || text.length > MAX_FILE_CHARS) continue;
    const matches = findMatches(text, pattern, MAX_MATCHES - total);
    if (matches.length === 0) continue;
    files.push({ path: paths[index], matches });
    total += matches.length;
  }
  return { files, total, cut: total >= MAX_MATCHES };
}

/** Reads every path (or takes the open tab's text), a few at a time; null for a file that can't be read. */
async function readAll(paths: string[], textOf: (path: string) => string | null): Promise<(string | null)[]> {
  const texts: (string | null)[] = new Array(paths.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < paths.length) {
      const index = next++;
      texts[index] = textOf(paths[index]) ?? (await readFile(paths[index]).catch(() => null));
    }
  };
  await Promise.all(Array.from({ length: READS_AT_ONCE }, worker));
  return texts;
}
