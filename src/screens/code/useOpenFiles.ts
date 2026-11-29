/**
 * Code screen: the open files (tabs) and everything that reads or writes them: open, save,
 * close with an unsaved-changes prompt, apply a mentor suggestion, and reveal a line.
 *
 * The tab state itself is the editor module's pure reducer (openFiles.ts); this hook adds the
 * disk and Monaco work around it, carried over from the earlier App.tsx. It also remembers,
 * per file, the text at the last commit when that is known, for the gutter marks (see
 * `baseFor` below). Talks to the disk only through the files module.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { baseName, readFile, writeFile } from "../../modules/files";
import {
  EMPTY_OPEN_FILES,
  OpenFile,
  OpenFilesState,
  RevealRequest,
  activeFile,
  applyLineEdit,
  disposeModel,
  isDirty,
  modelText,
  openFilesReducer,
} from "../../modules/editor";
import type { ChangeKind } from "../../modules/git";
import { locateLines } from "../../modules/mentor_chat";
import type { IdeaEdit, SavedFile } from "../../modules/mentor_chat";

/** Git's view of one file: a change kind, null for unchanged, undefined while not known yet. */
export type GitKindOf = (path: string) => ChangeKind | null | undefined;

/** Everything the Code screen does with open files. */
export interface OpenFilesHandle {
  tabs: OpenFilesState;
  current: OpenFile | undefined;
  /** Opens a file in a tab (or brings its tab forward). `createIfMissing` opens a planned file that does not exist yet as an empty tab. */
  openFile: (path: string, createIfMissing?: boolean) => Promise<boolean>;
  /** Records an edit typed in the editor. */
  edit: (path: string, text: string) => void;
  /** Writes `text` to disk. Resolves to true when saved. */
  saveFile: (path: string, text: string) => Promise<boolean>;
  /** Saves the file in front with the editor's freshest text (⌘S from anywhere). */
  saveCurrent: () => Promise<boolean>;
  /** Closes a tab, asking first when it has unsaved changes. */
  closeTab: (path: string) => Promise<void>;
  /** Replaces lines of a file as one undoable edit, then shows them. */
  /**
   * Applies a Mentor "Apply": finds `edit.oldLines` in the file as it is now (they may have
   * moved) and replaces them as one undo step. Resolves false, changing nothing, when those
   * lines are no longer in the file (edited since the save) or the file can't be opened.
   */
  applyEdit: (edit: IdeaEdit) => Promise<boolean>;
  /** Opens a file and scrolls to a line, highlighting it. */
  revealLine: (path: string, line: number) => Promise<void>;
  reveal: RevealRequest | null;
  /** The last successful save, for the Mentor's "another way" ideas. */
  lastSaved: SavedFile | null;
  /** The text at the last commit for the gutter marks, or null when not known. */
  baseTextOf: (path: string) => string | null;
  /** After a commit: files git now calls unchanged take their saved text as the new base. */
  rebase: (kindOf: GitKindOf) => void;
  /** The last error (could not open or save), shown quietly in the footer; null when fine. */
  error: string | null;
}

/**
 * The committed text of a file we just read, when we can know it without asking git for it:
 * unchanged since the last commit means the disk text *is* the committed text; a file git does
 * not track yet has no committed text (every line is new). For a modified file it is unknown.
 */
function baseFor(kind: ChangeKind | null | undefined, diskText: string): string | null {
  if (kind === null) return diskText;
  if (kind === "new") return "";
  return null;
}

/**
 * Keeps the open files of one project. `kindOf` says what git thinks of a file. `headText`
 * (optional) reads a file's text at the last commit from git; it fills in the gutter-mark base
 * for files that were already modified when opened, which `baseFor` can't know. The Code screen
 * remounts this hook for each project, so a new project always starts with no tabs.
 */
export function useOpenFiles(kindOf: GitKindOf, headText?: (path: string) => Promise<string | null>): OpenFilesHandle {
  const [tabs, dispatch] = useReducer(openFilesReducer, EMPTY_OPEN_FILES);
  const [bases, setBases] = useState<Record<string, string | null>>({});
  const [lastSaved, setLastSaved] = useState<SavedFile | null>(null);
  const [reveal, setReveal] = useState<RevealRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Async actions read the newest tabs and git view through refs, not stale closures.
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const kindOfRef = useRef(kindOf);
  kindOfRef.current = kindOf;
  const headTextRef = useRef(headText);
  headTextRef.current = headText;

  /** Asks git for the committed text of a file whose base we couldn't work out, then stores it. */
  const fillBaseFromGit = useCallback((path: string) => {
    headTextRef.current?.(path)
      .then((committed) => committed !== null && setBases((now) => (now[path] === null ? { ...now, [path]: committed } : now)))
      .catch(() => undefined); // No marks for this file is the only consequence.
  }, []);

  useDisposeClosedModels(tabs);

  const openFile = useCallback(async (path: string, createIfMissing = false) => {
    if (tabsRef.current.files.some((f) => f.path === path)) {
      dispatch({ type: "selected", path });
      return true;
    }
    try {
      const text = await readFile(path).catch((reason) => {
        if (createIfMissing) return null;
        throw reason;
      });
      dispatch({ type: "opened", path, text: text ?? "" });
      const base = text === null ? "" : baseFor(kindOfRef.current(path), text);
      setBases((now) => ({ ...now, [path]: base }));
      if (base === null) fillBaseFromGit(path);
      setError(null);
      return true;
    } catch (reason) {
      setError(String(reason));
      return false;
    }
  }, [fillBaseFromGit]);

  const saveFile = useCallback(async (path: string, text: string) => {
    try {
      await writeFile(path, text);
      // Also record the text as edited, in case ⌘S arrived before the last edit reached state.
      dispatch({ type: "edited", path, text });
      dispatch({ type: "saved", path, text });
      setLastSaved({ path, text, at: Date.now() });
      setError(null);
      return true;
    } catch (reason) {
      setError(String(reason));
      return false;
    }
  }, []);

  const saveCurrent = useCallback(async () => {
    const file = activeFile(tabsRef.current);
    if (!file) return false;
    return saveFile(file.path, modelText(file.path) ?? file.text);
  }, [saveFile]);

  const closeTab = useCallback(async (path: string) => {
    const file = tabsRef.current.files.find((f) => f.path === path);
    if (file && isDirty(file)) {
      const discard = await ask(`${baseName(path)} has unsaved changes. Close it anyway?`, {
        title: "Unsaved changes",
        kind: "warning",
        okLabel: "Close without saving",
        cancelLabel: "Keep open",
      });
      if (!discard) return;
    }
    dispatch({ type: "closed", path });
  }, []);

  const revealLine = useCallback(
    async (path: string, line: number) => {
      if (await openFile(path)) setReveal({ path, line, id: Date.now() });
    },
    [openFile],
  );

  const applyEdit = useCallback(
    async ({ path, oldLines, fromLine, newText }: IdeaEdit) => {
      if (!(await openFile(path))) return false;
      const file = tabsRef.current.files.find((f) => f.path === path);
      const before = modelText(path) ?? file?.text ?? (await readFile(path));
      // Never trust the saved line numbers alone: the person may have typed since the save.
      const place = locateLines(before, oldLines, fromLine);
      if (!place) return false;
      dispatch({ type: "edited", path, text: applyLineEdit(path, before, place.fromLine, place.toLine, newText) });
      setReveal({ path, line: place.fromLine, id: Date.now() });
      return true;
    },
    [openFile],
  );

  const rebase = useCallback((kindOfNow: GitKindOf) => {
    const next: Record<string, string | null> = {};
    for (const file of tabsRef.current.files) next[file.path] = baseFor(kindOfNow(file.path), file.savedText);
    setBases(next);
    for (const path of Object.keys(next)) if (next[path] === null) fillBaseFromGit(path);
  }, [fillBaseFromGit]);

  const edit = useCallback((path: string, text: string) => dispatch({ type: "edited", path, text }), []);
  const baseTextOf = useCallback((path: string) => bases[path] ?? null, [bases]);

  const current = activeFile(tabs);
  return { tabs, current, openFile, edit, saveFile, saveCurrent, closeTab, applyEdit, revealLine, reveal, lastSaved, baseTextOf, rebase, error };
}

/**
 * Once a tab is closed, forgets Monaco's copy of the file, so reopening it reads the disk again.
 * Runs after the editor has switched away from that file, so it never disposes the shown one.
 */
function useDisposeClosedModels(tabs: OpenFilesState) {
  const previous = useRef<string[]>([]);
  useEffect(() => {
    const open = new Set(tabs.files.map((f) => f.path));
    for (const path of previous.current) if (!open.has(path)) disposeModel(path);
    previous.current = [...open];
  }, [tabs.files]);
}
