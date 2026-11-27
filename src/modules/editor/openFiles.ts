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
