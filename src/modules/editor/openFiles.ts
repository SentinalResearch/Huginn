/**
 * `editor` module: the list of open files (the tabs) and which one is showing.
 *
 * Written as a React reducer: one pure function that takes the current state and an action
 * and returns the new state. Every change to the tabs goes through `openFilesReducer`, so you
 * can read this one file to know everything tabs can do. It has no Tauri or React imports and
 * is tested directly in openFiles.test.ts.
 */

/** One open file. */
export interface OpenFile {
  /** Absolute path; the tab's unique id. */
  path: string;
  /** Text as last read from or saved to disk. */
  savedText: string;
  /** Text in the editor now, which may include unsaved edits. */
  text: string;
}

/** All open tabs, in the order they were opened, plus the one in front. */
export interface OpenFilesState {
  files: OpenFile[];
  /** Path of the tab showing in the editor, or null when no file is open. */
  activePath: string | null;
}

/** Everything that can happen to the tabs. */
export type OpenFilesAction =
  | { type: "opened"; path: string; text: string }
  | { type: "selected"; path: string }
  | { type: "edited"; path: string; text: string }
  | { type: "saved"; path: string; text: string }
  // The file changed on disk and the tab takes the new text (no unsaved edits were lost).
  | { type: "reloaded"; path: string; text: string }
  // The file changed on disk but the person kept their edits: only the disk copy is recorded,
  // so the tab stays dirty and the next save knows it is replacing this newer text on purpose.
  | { type: "diskChanged"; path: string; text: string }
  | { type: "closed"; path: string }
  | { type: "closedAll" };

/** No tabs open. */
export const EMPTY_OPEN_FILES: OpenFilesState = { files: [], activePath: null };

/** True when the file has edits that are not on disk yet. Shown as a dot on its tab. */
export function isDirty(file: OpenFile): boolean {
  return file.text !== file.savedText;
}

/** The file showing in the editor, or undefined when none is open. */
export function activeFile(state: OpenFilesState): OpenFile | undefined {
  return state.files.find((f) => f.path === state.activePath);
}

/**
 * What to do with an open tab now that its file on disk holds `diskText`:
 * - "same": nothing changed that matters (the disk has the text the tab already knows);
 * - "reload": take the disk text, nothing is lost (the tab has no unsaved edits, or its edits
 *   are exactly what is now on disk);
 * - "conflict": the tab has unsaved edits and the disk has different, newer text. Only the
 *   person can choose which to keep, so the caller asks.
 */
export type DiskChange = "same" | "reload" | "conflict";

/** Decides the `DiskChange` for `file` given the text now on disk. Pure. */
export function diskChangeFor(file: OpenFile, diskText: string): DiskChange {
  if (diskText === file.savedText) return "same";
  if (!isDirty(file) || diskText === file.text) return "reload";
  return "conflict";
}

/** Returns the new tab state after `action`. Never changes `state` itself. */
export function openFilesReducer(state: OpenFilesState, action: OpenFilesAction): OpenFilesState {
  switch (action.type) {
    case "opened": {
      // Opening a file that already has a tab just brings that tab to the front, keeping edits.
      const alreadyOpen = state.files.some((f) => f.path === action.path);
      const files = alreadyOpen
        ? state.files
        : [...state.files, { path: action.path, savedText: action.text, text: action.text }];
      return { files, activePath: action.path };
    }
    case "selected":
      return { ...state, activePath: action.path };
    case "edited":
      return { ...state, files: updateFile(state.files, action.path, { text: action.text }) };
    case "saved":
      // Record exactly the text that was written, which may be older than what is now typed.
      return { ...state, files: updateFile(state.files, action.path, { savedText: action.text }) };
    case "reloaded":
      return { ...state, files: updateFile(state.files, action.path, { text: action.text, savedText: action.text }) };
    case "diskChanged":
      return { ...state, files: updateFile(state.files, action.path, { savedText: action.text }) };
    case "closed":
      return closeFile(state, action.path);
    case "closedAll":
      return EMPTY_OPEN_FILES;
  }
}

/** Returns `files` with the file at `path` changed by `changes`. */
function updateFile(files: OpenFile[], path: string, changes: Partial<OpenFile>): OpenFile[] {
  return files.map((f) => (f.path === path ? { ...f, ...changes } : f));
}

/**
 * Removes a tab. If it was the one in front, the tab to its right comes forward
 * (or the one to its left if it was last), the way most editors behave.
 */
function closeFile(state: OpenFilesState, path: string): OpenFilesState {
  const index = state.files.findIndex((f) => f.path === path);
  if (index === -1) return state;
  const files = state.files.filter((f) => f.path !== path);
  if (state.activePath !== path) return { ...state, files };
  const neighbour = files[Math.min(index, files.length - 1)];
  return { files, activePath: neighbour ? neighbour.path : null };
}
