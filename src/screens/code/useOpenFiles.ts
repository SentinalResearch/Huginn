/**
 * Code screen: the open files (tabs) and everything that reads or writes them: open, save,
 * close with an unsaved-changes prompt, apply a mentor suggestion, and reveal a line. Also the
 * editor groups: several editors side by side, each with its own tabs.
 *
 * Two pure reducers from the editor module hold the state: openFiles.ts keeps each open file's
 * text (once, however many groups show it), and editorGroups.ts keeps which group shows which
 * files and how the groups are laid out. This hook adds the disk and Monaco work around them. It also remembers,
 * per file, the text at the last commit when that is known, for the gutter marks (see
 * `baseFor` below). Talks to the disk only through the files module.
 *
 * Files changed on disk behind a tab (a `git pull`, a formatter, another editor): `syncWithDisk`
 * re-reads every open tab; tabs without edits take the new text, and a tab with unsaved edits
 * asks the person (diskPrompts.ts). `saveFile` also checks the disk first, so a stale tab never
 * silently overwrites a newer file, even when the watcher has not reported the change yet.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { baseName, readFile, writeFile } from "../../modules/files";
import {
  EMPTY_EDITOR_GROUPS,
  EMPTY_OPEN_FILES,
  EditorGroupsAction,
  EditorGroupsState,
  OpenFile,
  OpenFilesState,
  RevealRequest,
  activeFile,
  applyLineEdit,
  diskChangeFor,
  disposeModel,
  editorGroupsReducer,
  focusedGroup,
  groupsShowing,
  isDirty,
  modelText,
  openFilesReducer,
  replaceModelText,
  restoreGroups,
} from "../../modules/editor";
import type { DropSide } from "../../modules/ui_kit";
import { askOverwrite, askReloadOrKeep } from "./diskPrompts";
import type { ChangeKind } from "../../modules/git";
import { locateLines } from "../../modules/mentor_chat";
import type { IdeaEdit, SavedFile } from "../../modules/mentor_chat";

/** Git's view of one file: a change kind, null for unchanged, undefined while not known yet. */
export type GitKindOf = (path: string) => ChangeKind | null | undefined;

/** Everything the Code screen does with open files. */
export interface OpenFilesHandle {
  /** Every open file (each once, whichever groups show it); `activePath` is the focused group's file. */
  tabs: OpenFilesState;
  /** The file in front in the focused group. */
  current: OpenFile | undefined;
  /** The editor groups: their tabs, layout and which one is focused. */
  groups: EditorGroupsState;
  /**
   * Opens a file in a tab of the focused group (or `groupId`), or brings its tab forward.
   * `createIfMissing` opens a planned file that does not exist yet as an empty tab.
   */
  openFile: (path: string, createIfMissing?: boolean, groupId?: string) => Promise<boolean>;
  /** Brings a tab of a group forward and focuses that group. */
  selectTab: (path: string, groupId: string) => void;
  /** Gives the keyboard focus (for ⌘S, new files, the crumbs) to a group. */
  focusGroup: (groupId: string) => void;
  /** Opens a new group beside the focused one, on `side`, showing the same file. */
  splitGroup: (side: DropSide) => void;
  /** A tab dragged from one group onto another (or onto an edge): see editorGroups.ts `moved`. */
  moveTab: (path: string, fromGroupId: string, toGroupId: string, side: DropSide) => void;
  /** A divider between groups was dragged (see ui_kit SplitView `onResize`). */
  resizeGroups: (splitId: string, index: number, boundary: number, minShare: number) => void;
  /** Puts back a saved groups layout once the files are reopened (session store); `open` is the files that did reopen. */
  restoreLayout: (saved: unknown, open: string[]) => void;
  /** Records an edit typed in the editor. */
  edit: (path: string, text: string) => void;
  /**
   * Writes `text` to disk. Resolves to true when saved. If the file changed on disk since the
   * tab last read it, asks first and resolves false when the person keeps the disk version.
   */
  saveFile: (path: string, text: string) => Promise<boolean>;
  /** Saves the file in front with the editor's freshest text (⌘S from anywhere). */
  saveCurrent: () => Promise<boolean>;
  /**
   * Closes a file's tab in one group, or in every group when `groupId` is left out (a file
   * renamed or moved to the Trash). Asks first when this closes the file's last tab and it
   * has unsaved changes.
   */
  closeTab: (path: string, groupId?: string) => Promise<void>;
  /**
   * Applies a Mentor "Apply": finds `edit.oldLines` in the file as it is now (they may have
   * moved) and replaces them as one undo step. Resolves false, changing nothing, when those
   * lines are no longer in the file (edited since the save) or the file can't be opened.
   */
  applyEdit: (edit: IdeaEdit) => Promise<boolean>;
  /** Opens a file and scrolls to a line, highlighting it. */
  revealLine: (path: string, line: number) => Promise<void>;
  /** Moves the focused editor's cursor to a line and column of an open file, without the highlight (Back and Forward). */
  showPlace: (path: string, line: number, column: number) => void;
  reveal: RevealRequest | null;
  /** The last successful save, for the Mentor's "another way" ideas. */
  lastSaved: SavedFile | null;
  /** The text at the last commit for the gutter marks, or null when not known. */
  baseTextOf: (path: string) => string | null;
  /** After a commit: files git now calls unchanged take their saved text as the new base. */
  rebase: (kindOf: GitKindOf) => void;
  /**
   * Re-reads every open tab's file and catches up with changes made outside the app: clean
   * tabs reload, tabs with unsaved edits ask. Missing or unreadable files are left alone.
   */
  syncWithDisk: () => Promise<void>;
  /**
   * Find in files' "Replace all": runs `change` on each file in `paths`. A file open in a tab
   * becomes an unsaved edit there (one ⌘Z step); any other file is written to disk.
   */
  replaceInFiles: (paths: string[], change: (text: string) => string) => Promise<void>;
  /** The last error (could not open or save), shown in a note over the code; null when fine. */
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
 * for files that were already modified when opened, which `baseFor` can't know. `prepareSave`
 * (optional) changes the text just before it is written: format on save (Ruff). The Code screen
 * remounts this hook for each project, so a new project always starts with no tabs.
 */
export function useOpenFiles(
  kindOf: GitKindOf,
  headText?: (path: string) => Promise<string | null>,
  prepareSave?: (path: string, text: string) => Promise<string>,
): OpenFilesHandle {
  const [documents, dispatch] = useReducer(openFilesReducer, EMPTY_OPEN_FILES);
  const [groups, groupsDispatch] = useReducer(editorGroupsReducer, EMPTY_EDITOR_GROUPS);
  // What callers see as "the tabs": every open file, with the focused group's file in front.
  const tabs: OpenFilesState = { files: documents.files, activePath: focusedGroup(groups).activePath };
  const [bases, setBases] = useState<Record<string, string | null>>({});
  const [lastSaved, setLastSaved] = useState<SavedFile | null>(null);
  const [reveal, setReveal] = useState<RevealRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Async actions read the newest tabs and git view through refs, not stale closures.
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const kindOfRef = useRef(kindOf);
  kindOfRef.current = kindOf;
  const headTextRef = useRef(headText);
  headTextRef.current = headText;
  const prepareSaveRef = useRef(prepareSave);
  prepareSaveRef.current = prepareSave;

  /** Asks git for the committed text of a file whose base we couldn't work out, then stores it. */
  const fillBaseFromGit = useCallback((path: string) => {
    headTextRef.current?.(path)
      .then((committed) => committed !== null && setBases((now) => (now[path] === null ? { ...now, [path]: committed } : now)))
      .catch(() => undefined); // No marks for this file is the only consequence.
  }, []);

  useDisposeClosedModels(documents);

  const openFile = useCallback(async (path: string, createIfMissing = false, groupId?: string) => {
    if (tabsRef.current.files.some((f) => f.path === path)) {
      groupsDispatch({ type: "opened", path, groupId });
      return true;
    }
    try {
      const text = await readFile(path).catch((reason) => {
        if (createIfMissing) return null;
        throw reason;
      });
      dispatch({ type: "opened", path, text: text ?? "" });
      groupsDispatch({ type: "opened", path, groupId });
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

  const saveFile = useCallback(async (path: string, typed: string) => {
    try {
      const text = await prepared(path, typed, prepareSaveRef.current);
      if (!(await safeToWrite(tabsRef.current, path, text))) return false;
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
    const file = activeFile({ files: tabsRef.current.files, activePath: focusedGroup(groupsRef.current).activePath });
    if (!file) return false;
    return saveFile(file.path, modelText(file.path) ?? file.text);
  }, [saveFile]);

  const closeTab = useCallback(async (path: string, groupId?: string) => {
    // Another group still shows the file: only this tab goes, the file stays open.
    if (groupId && groupsShowing(groupsRef.current, path) > 1) {
      groupsDispatch({ type: "closed", path, groupId });
      return;
    }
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
    groupsDispatch({ type: "closedEverywhere", path });
    dispatch({ type: "closed", path });
  }, []);

  const revealLine = useCallback(
    async (path: string, line: number) => {
      if (await openFile(path)) setReveal({ path, line, id: Date.now() });
    },
    [openFile],
  );

  const showPlace = useCallback((path: string, line: number, column: number) => {
    setReveal({ path, line, column, flash: false, id: Date.now() });
  }, []);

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

  // Paths whose "changed on disk" question is on screen, so a second event doesn't ask again.
  const asking = useRef(new Set<string>());
  const syncWithDisk = useCallback(async () => {
    for (const file of tabsRef.current.files) {
      const diskText = await readFile(file.path).catch(() => null);
      if (diskText === null || asking.current.has(file.path)) continue;
      // Compare against the newest typing, which may not have reached React state yet.
      const now = tabsRef.current.files.find((f) => f.path === file.path);
      if (!now) continue;
      const change = diskChangeFor({ ...now, text: modelText(now.path) ?? now.text }, diskText);
      if (change === "same") continue;
      let reload = change === "reload";
      if (!reload) {
        asking.current.add(file.path);
        reload = await askReloadOrKeep(file.path).finally(() => asking.current.delete(file.path));
      }
      if (!reload) {
        dispatch({ type: "diskChanged", path: file.path, text: diskText });
        continue;
      }
      replaceModelText(file.path, diskText);
      dispatch({ type: "reloaded", path: file.path, text: diskText });
      // The committed text may have moved too (a pull): ask git again for the gutter marks.
      setBases((all) => ({ ...all, [file.path]: null }));
      fillBaseFromGit(file.path);
    }
  }, [fillBaseFromGit]);

  const replaceInFiles = useCallback(async (paths: string[], change: (text: string) => string) => {
    for (const path of paths) {
      const tab = tabsRef.current.files.find((f) => f.path === path);
      try {
        const before = tab ? (modelText(path) ?? tab.text) : await readFile(path);
        const after = change(before);
        if (after === before) continue;
        if (!tab) {
          await writeFile(path, after);
          continue;
        }
        replaceModelText(path, after);
        dispatch({ type: "edited", path, text: after });
      } catch (reason) {
        setError(String(reason)); // One unwritable file should not stop the others.
      }
    }
  }, []);

  const edit = useCallback((path: string, text: string) => dispatch({ type: "edited", path, text }), []);
  const baseTextOf = useCallback((path: string) => bases[path] ?? null, [bases]);

  const groupActions = useGroupActions(groupsDispatch);

  const current = activeFile(tabs);
  return {
    tabs, current, groups, openFile, ...groupActions, edit, saveFile, saveCurrent, closeTab,
    applyEdit, revealLine, showPlace, reveal, lastSaved, baseTextOf, rebase, syncWithDisk, replaceInFiles, error,
  };
}

/** The group actions that only pass an action to the groups reducer. */
function useGroupActions(groupsDispatch: (action: EditorGroupsAction) => void) {
  const selectTab = useCallback((path: string, groupId: string) => groupsDispatch({ type: "selected", path, groupId }), [groupsDispatch]);
  const focusGroup = useCallback((groupId: string) => groupsDispatch({ type: "focused", groupId }), [groupsDispatch]);
  const splitGroup = useCallback((side: DropSide) => groupsDispatch({ type: "split", side }), [groupsDispatch]);
  const moveTab = useCallback(
    (path: string, fromGroupId: string, toGroupId: string, side: DropSide) => groupsDispatch({ type: "moved", path, fromGroupId, toGroupId, side }),
    [groupsDispatch],
  );
  const resizeGroups = useCallback(
    (splitId: string, index: number, boundary: number, minShare: number) => groupsDispatch({ type: "resized", splitId, index, boundary, minShare }),
    [groupsDispatch],
  );
  const restoreLayout = useCallback(
    (saved: unknown, open: string[]) => groupsDispatch({ type: "restored", state: restoreGroups(saved, open) }),
    [groupsDispatch],
  );
  return { selectTab, focusGroup, splitGroup, moveTab, resizeGroups, restoreLayout };
}

/**
 * The text to write for a save of `typed`: what `prepareSave` makes of it (formatted), shown in
 * the editor as one ⌘Z step. If the person typed while it worked, their newer text is not
 * overwritten: the unprepared text is saved instead.
 */
async function prepared(path: string, typed: string, prepareSave?: (path: string, text: string) => Promise<string>): Promise<string> {
  if (!prepareSave) return typed;
  const text = await prepareSave(path, typed);
  if (text === typed) return typed;
  const now = modelText(path);
  if (now !== null && now !== typed) return typed;
  replaceModelText(path, text);
  return text;
}

/**
 * True when saving `text` to `path` loses nothing: the file on disk still holds what the tab
 * last read or saved, or is gone, or already holds `text`. Otherwise asks the person.
 */
async function safeToWrite(tabs: OpenFilesState, path: string, text: string): Promise<boolean> {
  const file = tabs.files.find((f) => f.path === path);
  if (!file) return true;
  const diskText = await readFile(path).catch(() => null);
  if (diskText === null || diskText === file.savedText || diskText === text) return true;
  return askOverwrite(path);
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
