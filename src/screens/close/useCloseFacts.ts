/**
 * Close screen: what the wrap-up reads from disk: the project's files (to see which docs
 * exist), its Python code (to count lines and send to the review), and git's state (what is
 * not committed, and the branch).
 *
 * Read when the page is shown and again on `refresh()` (after a doc is drafted). Side effects:
 * walks the project folder and reads its .py files (files module), asks git (git module).
 */
import { useCallback, useEffect, useState } from "react";
import { listAllFiles, readFile, relativePath } from "../../modules/files";
import { gitBranch, gitChanges } from "../../modules/git";
import { formatWorked, sessionStats } from "../../modules/sessions";
import { codeLines } from "./closeData";
import type { CodeFile } from "./wrapUp";

/** Read at most this many Python files; a learner project has far fewer. */
const MAX_PYTHON_FILES = 200;

/** What the hook found. Values are null until known. */
export interface CloseFacts {
  /** Every project file, relative ("README.md", "docs/how-it-works.md"). */
  files: Set<string> | null;
  /** The Python files and their text. */
  code: CodeFile[] | null;
  /** Non-blank lines across the Python files. */
  pythonLines: number | null;
  uncommitted: number | null;
  branch: string | null;
  /** Work sessions logged for the project (session store), e.g. { sessions: 9, worked: "6 h 40 min" }. */
  work: { sessions: number; worked: string } | null;
}

const UNKNOWN: CloseFacts = { files: null, code: null, pythonLines: null, uncommitted: null, branch: null, work: null };

/** Reads the Python files' text; unreadable ones are skipped. */
async function readCode(root: string, paths: string[]): Promise<CodeFile[]> {
  const python = paths.filter((path) => path.endsWith(".py")).slice(0, MAX_PYTHON_FILES);
  const texts = await Promise.all(python.map((path) => readFile(`${root}/${path}`).catch(() => null)));
  return python.flatMap((path, index) => (texts[index] === null ? [] : [{ path, text: texts[index] as string }]));
}

/** Reads everything once. */
async function readFacts(root: string): Promise<CloseFacts> {
  const entries = await listAllFiles(root).catch(() => []);
  const paths = entries.map((entry) => relativePath(entry.path, root));
  const [code, changes, branch, time] = await Promise.all([
    readCode(root, paths),
    gitChanges(root).catch(() => null),
    gitBranch(root).catch(() => null),
    sessionStats(root).catch(() => null),
  ]);
  return {
    files: new Set(paths),
    code,
    pythonLines: code.reduce((total, file) => total + codeLines(file.text), 0),
    uncommitted: changes ? changes.length : null,
    branch,
    work: time ? { sessions: time.sessions, worked: formatWorked(time.totalSeconds) } : null,
  };
}

/** The disk facts for `root`, read when `active` turns true; `refresh` reads them again. */
export function useCloseFacts(root: string | null, active: boolean): CloseFacts & { refresh: () => void } {
  const [facts, setFacts] = useState<CloseFacts>(UNKNOWN);
  const [round, setRound] = useState(0);
  const refresh = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    if (!root || !active) return;
    let current = true; // Drop answers that arrive after the project changed.
    readFacts(root).then((found) => current && setFacts(found));
    return () => {
      current = false;
    };
  }, [root, active, round]);

  return { ...facts, refresh };
}
