/**
 * Code screen: Back and Forward through the places the person has been in the code, like a
 * web browser's buttons. Shown at the end of each tab row; also ⌃- and ⌃⇧- (as in VS Code)
 * and a mouse's back and forward side buttons (useCodeKeys.ts).
 *
 * Which cursor moves count as a new place is decided by the editor module's
 * navigationHistory.ts (another file, or a jump of more than ten lines). This hook records the
 * focused editor's cursor there, and on Back or Forward reopens the file, in the group it was
 * in when that group still exists, with the cursor where it was.
 */
import { useCallback, useRef, useState } from "react";
import {
  CodePlace,
  EMPTY_HISTORY,
  NavigationHistory,
  canGoBack,
  canGoForward,
  forgetFile,
  recordPlace,
  stepHistory,
} from "../../modules/editor";
import type { OpenFilesHandle } from "./useOpenFiles";

/** Back and Forward, for the buttons and keys. */
export interface NavigationHandle {
  canGoBack: boolean;
  canGoForward: boolean;
  goBack: () => void;
  goForward: () => void;
  /** Tells the history where the cursor is now (called on each cursor move in the focused editor). */
  record: (place: CodePlace) => void;
}

/**
 * Keeps the history of places for one project. Side effects of goBack/goForward: open a file
 * (read from disk if it is not open) and move the editor's cursor.
 */
export function useNavigation(files: OpenFilesHandle): NavigationHandle {
  const [history, setHistory] = useState<NavigationHistory>(EMPTY_HISTORY);
  // goBack and goForward read the newest history and files without being re-created each render.
  const historyRef = useRef(history);
  historyRef.current = history;
  const filesRef = useRef(files);
  filesRef.current = files;

  const record = useCallback((place: CodePlace) => setHistory((now) => recordPlace(now, place)), []);

  const step = useCallback(async (direction: -1 | 1) => {
    const result = stepHistory(historyRef.current, direction);
    if (!result) return;
    setHistory(result.history);
    const { place } = result;
    const open = filesRef.current;
    const groupId = place.groupId && open.groups.groups[place.groupId] ? place.groupId : undefined;
    if (await open.openFile(place.path, false, groupId)) {
      open.showPlace(place.path, place.line, place.column);
    } else {
      // The file is gone (deleted or renamed): drop its places so Back skips it next time.
      setHistory((now) => forgetFile(now, place.path));
    }
  }, []);

  return {
    canGoBack: canGoBack(history),
    canGoForward: canGoForward(history),
    goBack: useCallback(() => void step(-1), [step]),
    goForward: useCallback(() => void step(1), [step]),
    record,
  };
}
