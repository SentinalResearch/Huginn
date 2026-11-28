/**
 * Project screen: the facts on the left rail that come from disk, not from the plan: which
 * Python the project uses, how many files it has, and what git says is not committed yet.
 *
 * They are read again each time the page is shown (`active` turns true), so the numbers match
 * what the person just did on the Code screen. Side effects: reads .learneditor.json (through
 * project_setup), walks the project folder (files module) and asks git for changes (git module).
 */
import { useEffect, useState } from "react";
import { formatWorked, sessionStats } from "../../modules/sessions";
import { listAllFiles } from "../../modules/files";
import { gitChanges } from "../../modules/git";
import { projectConfig, shortVersion } from "../../modules/project_setup";
import type { ChangeSummary } from "./needs";
import type { AddedLines } from "./ticket";

/** What the hook found. Each value is null until it is known (or when it could not be read). */
export interface ProjectFacts {
  /** "3.12 · venv". */
  python: string | null;
  /** Project files, without .git, .venv, __pycache__ and other tool folders. */
  fileCount: number | null;
  changes: ChangeSummary | null;
  /** Lines added per changed file, for the ticket's file list. */
  added: AddedLines;
  /** Time worked on this project, e.g. "2 h 10 min", from the session store; null if unknown. */
  worked: string | null;
  /** True once the first reading finished (even if some parts could not be read). */
  ready: boolean;
}

/** Words for the environment kinds in .learneditor.json. */
const ENV_WORD = { venv: "venv", conda: "conda", existing: "system" } as const;

/** Reads the Python line from .learneditor.json, or null when the project has none. */
async function readPython(root: string): Promise<string | null> {
  const config = await projectConfig(root).catch(() => null);
  if (!config) return null;
  const version = config.pythonVersion ? shortVersion(config.pythonVersion) : "Python";
  return `${version} · ${ENV_WORD[config.env.kind] ?? config.env.kind}`;
}

/** Sums git's changes into a count and lines added and removed. */
async function readChanges(root: string): Promise<{ changes: ChangeSummary | null; added: AddedLines }> {
  try {
    const list = await gitChanges(root);
    const added: AddedLines = {};
    for (const change of list) added[change.path] = change.added;
    const sum = (pick: (c: (typeof list)[number]) => number) => list.reduce((total, c) => total + pick(c), 0);
    return { changes: { files: list.length, added: sum((c) => c.added), removed: sum((c) => c.removed) }, added };
  } catch {
    return { changes: null, added: {} };
  }
}

/** The disk facts for `root`, refreshed whenever the page is shown. */
export function useProjectFacts(root: string | null, active: boolean): ProjectFacts {
  const [facts, setFacts] = useState<ProjectFacts>({ python: null, fileCount: null, changes: null, added: {}, worked: null, ready: false });
  // Which project the facts were read for, so another project's facts never count as ready.
  const [readFor, setReadFor] = useState<string | null>(null);

  useEffect(() => {
    if (!root || !active) return;
    let current = true; // Ignore answers that arrive after the project changed.
    (async () => {
      const [python, files, git, time] = await Promise.all([
        readPython(root),
        listAllFiles(root).catch(() => null),
        readChanges(root),
        sessionStats(root).catch(() => null),
      ]);
      if (!current) return;
      const worked = time && time.sessions > 0 ? formatWorked(time.totalSeconds) : null;
      setFacts({ python, fileCount: files ? files.length : null, changes: git.changes, added: git.added, worked, ready: true });
      setReadFor(root);
    })();
    return () => {
      current = false;
    };
  }, [root, active]);

  return { ...facts, ready: facts.ready && readFor === root };
}
