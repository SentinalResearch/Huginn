/**
 * `debugger` module: the project's dots as React state, remembered in the session store (never in
 * the project's folder). Used by the Code screen, which hands them to the editor and to useDebugger.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { STATE_KEYS, loadState, saveStateSoon } from "../sessions";
import { Stops, cleanStops, toggleStop, withLines } from "./stops";

/** The dots, and the ways to change them. */
export interface StopsHandle {
  stops: Stops;
  /** Puts a dot beside `line` of the file at `path`, whose text is `text`, or takes it away. */
  toggle: (path: string, text: string, line: number) => void;
  /** The file was edited and its dots moved along with their lines. */
  moved: (path: string, lines: number[]) => void;
  /** Takes every dot of the project away. */
  clear: () => void;
}

/** The dots of the project at `root`. Side effects: reads them once, and saves each change. */
export function useStops(root: string): StopsHandle {
  // Null until the saved ones are read, so the empty start is never saved over them.
  const [stops, setStops] = useState<Stops | null>(null);
  useEffect(() => {
    let current = true;
    void loadState<unknown>(root, STATE_KEYS.stops).then((saved) => current && setStops((now) => now ?? cleanStops(saved)));
    return () => {
      current = false;
    };
  }, [root]);

  const change = useCallback(
    (next: (stops: Stops) => Stops) =>
      setStops((now) => {
        const changed = next(now ?? {});
        saveStateSoon(root, STATE_KEYS.stops, changed);
        return changed;
      }),
    [root],
  );
  return useMemo(
    () => ({
      stops: stops ?? {},
      toggle: (path, text, line) => change((now) => toggleStop(now, path, text, line)),
      moved: (path, lines) => change((now) => withLines(now, path, lines)),
      clear: () => change(() => ({})),
    }),
    [stops, change],
  );
}
