/**
 * `git` module: a React hook with the project's current changes (what `git_changes` lists),
 * kept fresh. Used by ChangesLine and CommitSheet.
 *
 * It re-reads the changes when the project changes, when the window gets focus (the person
 * may have edited or committed in another app), when `refreshSignal` changes, and after a
 * commit made here. That last one travels as a window event, so the changes line in the Files
 * panel hears about a commit from the Commit page without the parent wiring them together.
 */
import { useCallback, useEffect, useState } from "react";
import { FileChange, gitChanges } from "./api";

/** The window event sent after a commit made in the app. */
const GIT_CHANGED_EVENT = "learn-editor:git-changed";

/** Tells every `useChanges` in the window to re-read (call after a commit). */
export function announceGitChanged(): void {
  window.dispatchEvent(new Event(GIT_CHANGED_EVENT));
}

/** What the hook returns. */
export interface ChangesHandle {
  /** The changes, or an empty list (also when `root` is not a git repository). */
  changes: FileChange[];
  /** True until the first read finishes. */
  loading: boolean;
  /** Why the last read failed, or null. */
  error: string | null;
  /** Reads the changes again now. */
  refresh: () => void;
}

/**
 * The changes in the project at `root`. `refreshSignal`: any new value re-reads them.
 * Side effects: calls `git_changes` (reads the repository only).
 */
export function useChanges(root: string, refreshSignal?: unknown): ChangesHandle {
  const [changes, setChanges] = useState<FileChange[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Bumped to re-run the reading effect.
  const [generation, setGeneration] = useState(0);
  const refresh = useCallback(() => setGeneration((n) => n + 1), []);

  useEffect(() => {
    let current = true; // False once a newer read started, so old results are dropped.
    gitChanges(root)
      .then((found) => {
        if (!current) return;
        setChanges(found);
        setError(null);
      })
      .catch((reason) => {
        if (current) setError(String(reason));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [root, generation, refreshSignal]);

  useEffect(() => {
    window.addEventListener("focus", refresh);
    window.addEventListener(GIT_CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener(GIT_CHANGED_EVENT, refresh);
    };
  }, [refresh]);

  return { changes, loading, error, refresh };
}
