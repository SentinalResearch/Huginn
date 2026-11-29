/**
 * `editor` module: the list behind the Back and Forward buttons, like a web browser's history
 * but for places in code. A "place" is a file and a cursor position.
 *
 * Not every cursor move is a place worth going back to, or Back would step one line at a time.
 * A new place is recorded when the cursor lands in another file, or jumps further than
 * `JUMP_LINES` within a file (a click far away, go to definition, a test row, a mentor link).
 * Small moves (typing, arrow keys) just update the current place, so Back returns to where the
 * person last *was*, not to every line they passed through.
 *
 * Pure functions, no React or Monaco: navigationHistory.test.ts shows each behaviour. The Code
 * screen keeps one history for all editor groups (useNavigation.ts).
 */

/** A place in the code. */
export interface CodePlace {
  /** Absolute path of the file. */
  path: string;
  /** 1-based line. */
  line: number;
  /** 1-based column. */
  column: number;
  /** The editor group it was in, to go back there when that group still exists. */
  groupId?: string;
}

/** The places visited, and where in that list the person is now. */
export interface NavigationHistory {
  places: CodePlace[];
  /** Index of the current place in `places`; -1 when nothing is recorded yet. */
  index: number;
}

/** No places yet. */
export const EMPTY_HISTORY: NavigationHistory = { places: [], index: -1 };

/** A move of more lines than this, within one file, counts as going somewhere new. */
export const JUMP_LINES = 10;

/** The most places kept; the oldest are dropped first. */
export const MAX_PLACES = 50;

/**
 * Records that the cursor is at `place`. A new file or a big jump adds a place (and drops any
 * places ahead of the current one, as a browser does after Back then a new link); a small move
 * updates the current place.
 */
export function recordPlace(history: NavigationHistory, place: CodePlace): NavigationHistory {
  const current = history.places[history.index];
  if (current && !isJump(current, place)) {
    const places = [...history.places];
    places[history.index] = place;
    return { ...history, places };
  }
  const places = [...history.places.slice(0, history.index + 1), place].slice(-MAX_PLACES);
  return { places, index: places.length - 1 };
}

/** True when going from `from` to `to` is a new place rather than a small move. */
function isJump(from: CodePlace, to: CodePlace): boolean {
  return from.path !== to.path || Math.abs(from.line - to.line) > JUMP_LINES;
}

/** True when there is a place to go back to. */
export function canGoBack(history: NavigationHistory): boolean {
  return history.index > 0;
}

/** True when Back was used and there is a place ahead again. */
export function canGoForward(history: NavigationHistory): boolean {
  return history.index < history.places.length - 1;
}

/** One step back (or forward, with `step` 1). Returns the new history and the place to show, or null at the end. */
export function stepHistory(history: NavigationHistory, step: -1 | 1): { history: NavigationHistory; place: CodePlace } | null {
  const index = history.index + step;
  const place = history.places[index];
  if (!place) return null;
  return { history: { ...history, index }, place };
}

/** Forgets the places in a closed or deleted file, keeping the person's position sensible. */
export function forgetFile(history: NavigationHistory, path: string): NavigationHistory {
  const before = history.places.slice(0, history.index + 1).filter((place) => place.path !== path).length;
  const places = history.places.filter((place) => place.path !== path);
  return { places, index: Math.min(Math.max(before - 1, places.length ? 0 : -1), places.length - 1) };
}
