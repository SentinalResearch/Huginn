/**
 * `code_map` module: a React hook holding the map of the open project.
 *
 * Used by the Map screen. The map is read again each time the screen is shown (`active` turns
 * true), because the person usually comes from the Code screen with new code. Reading takes a
 * fraction of a second; while it runs the old map stays on screen.
 */
import { useEffect, useRef, useState } from "react";
import { buildCodeMap } from "./api";
import type { CodeMap } from "./types";

/** The map and its state. */
export interface CodeMapState {
  /** The latest map, or null before the first one (or when it could not be read). */
  map: CodeMap | null;
  /** True while the code is being read. */
  loading: boolean;
  /** Why there is no map, or null. */
  note: string | null;
}

/**
 * The map of the project at `root`, read again whenever `active` becomes true.
 * Side effects: runs the project's Python on the parser (code_map_build). Results for a
 * project that was closed meanwhile are dropped.
 */
export function useCodeMap(root: string | null, active: boolean): CodeMapState {
  const [state, setState] = useState<CodeMapState>({ map: null, loading: false, note: null });
  const currentRoot = useRef(root);
  currentRoot.current = root;

  // A new project: forget the old map at once, so it never shows under the new name.
  useEffect(() => setState({ map: null, loading: false, note: null }), [root]);

  useEffect(() => {
    if (!active || !root) return;
    setState((old) => ({ ...old, loading: true }));
    buildCodeMap(root)
      .then((report) => currentRoot.current === root && setState({ map: report.map, loading: false, note: report.note }))
      .catch((error) => currentRoot.current === root && setState({ map: null, loading: false, note: String(error) }));
  }, [root, active]);

  return state;
}
