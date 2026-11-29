/**
 * Code screen: the project's git state (changed files and branch) and the project's Python.
 *
 * Re-read when the project opens, when the window comes back into focus (the person may have
 * changed things in another app), when files in the project change on disk (a `git pull` in
 * the terminal panel, a copy in Finder: the files module's folder watch), and when the screen
 * asks (after a save or a commit). Each refresh also bumps `treeSignal`, so the file tree re-reads its folders
 * and shows files that appeared. Talks to Tauri only through the git, files and project_setup modules.
 */
import { useCallback, useEffect, useState } from "react";
import { FileStatus, gitAhead, gitBranch, gitStatus } from "../../modules/git";
import { onFilesChanged, readFile, unwatchFolder, watchFolder } from "../../modules/files";
import { projectConfig } from "../../modules/project_setup";
import { PythonEnv, describePythonEnv, pyvenvPathFor } from "./pythonEnv";

/** What the screen gets back. */
export interface ProjectStatus {
  /** Changed files, from `gitStatus`; null until the first answer. */
  statuses: FileStatus[] | null;
  /** Current branch, or null (no repository, no commits yet, or detached). */
  branch: string | null;
  /** Commits on this branch that its upstream doesn't have yet (as last fetched); 0 if none or no upstream. */
  ahead: number;
  python: PythonEnv;
  /** Increases on each refresh; pass to FileTree's `refreshSignal`. */
  treeSignal: number;
  /** Re-reads everything. Resolves to the new statuses (empty when git could not answer). */
  refresh: () => Promise<FileStatus[]>;
}

/** Used until the project's Python is known. */
const DEFAULT_PYTHON: PythonEnv = { interpreter: "python3", label: "Python 3", activate: null };

/** Reads a file's text, or null when it does not exist or cannot be read. */
async function readOrNull(path: string | null): Promise<string | null> {
  if (!path) return null;
  return readFile(path).catch(() => null);
}

/**
 * Reads `.learneditor.json` (through project_setup) and `pyvenv.cfg`, and decides which Python
 * runs files. A broken config is treated as none, so a typo never stops the Run button.
 */
async function loadPython(root: string): Promise<PythonEnv> {
  const config = await projectConfig(root).catch(() => null);
  const pyvenvText = await readOrNull(pyvenvPathFor(root, config));
  return describePythonEnv({ root, config, pyvenvText });
}

/**
 * Keeps git status, branch and Python for `root` (null when no project is open).
 * Side effects: Tauri calls (git, file reads), a window "focus" listener, and a watch on the
 * project folder (started here, stopped when the project closes).
 */
export function useProjectStatus(root: string | null): ProjectStatus {
  const [statuses, setStatuses] = useState<FileStatus[] | null>(null);
  const [branch, setBranch] = useState<string | null>(null);
  const [ahead, setAhead] = useState(0);
  const [python, setPython] = useState<PythonEnv>(DEFAULT_PYTHON);
  const [treeSignal, setTreeSignal] = useState(0);

  const refresh = useCallback(async () => {
    if (!root) return [];
    setTreeSignal((n) => n + 1);
    gitBranch(root).then(setBranch).catch(() => setBranch(null));
    gitAhead(root).then(setAhead).catch(() => setAhead(0));
    loadPython(root).then(setPython).catch(() => setPython(DEFAULT_PYTHON));
    const next = await gitStatus(root).catch(() => [] as FileStatus[]);
    setStatuses(next);
    return next;
  }, [root]);

  // A new project starts from nothing, then reads its state.
  useEffect(() => {
    setStatuses(null);
    setBranch(null);
    setAhead(0);
    setPython(DEFAULT_PYTHON);
    refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  useFolderWatch(root, refresh);

  return { statuses, branch, ahead, python, treeSignal, refresh };
}

/**
 * Watches the project folder at `root` and calls `refresh` when files in it change on disk.
 * Rust already gathers bursts into one event per half second, so no extra delay is added here.
 * If the watch cannot start, nothing breaks: the focus refresh above still catches up.
 */
function useFolderWatch(root: string | null, refresh: () => Promise<unknown>) {
  useEffect(() => {
    if (!root) return;
    watchFolder(root).catch(() => undefined);
    // The payload names the watched folder: ignore a late event from a project just closed.
    const stop = onFilesChanged((changedRoot) => changedRoot === root && void refresh());
    return () => {
      stop.then((unlisten) => unlisten()).catch(() => undefined);
      unwatchFolder(root).catch(() => undefined);
    };
  }, [root, refresh]);
}
