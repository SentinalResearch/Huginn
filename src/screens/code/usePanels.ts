/**
 * Code screen: which panels are open around the code (Files left, Terminal bottom, Mentor
 * right), and the room the editor makes for them.
 *
 * As in the mockup's `panels()` script, the room is three CSS variables on the `#win` element
 * (App renders `<div className="win" id="win">`): `--lw`, `--rw` and `--bw`. The design
 * stylesheet (09-code-editor.css) moves `#v-code` and the terminal sheet by them, with a soft
 * transition, so the editor shrinks instead of being covered. Panels open independently.
 *
 * The open/closed state lives here and survives screen switches (the screen stays mounted);
 * the variables are only set while the screen is showing, so other screens get the full window.
 */
import { useCallback, useEffect, useState } from "react";

/** The three panels. */
export type PanelName = "files" | "terminal" | "mentor";

/** Open (true) or closed for each panel. */
export type Panels = Record<PanelName, boolean>;

/** Panel sizes from the mockup: Files 240 px wide, Mentor 400 px wide, Terminal 208 px tall. */
const FILES_WIDTH = "240px";
const MENTOR_WIDTH = "400px";
const TERMINAL_HEIGHT = "208px";
const NONE = "0px";

/** The id of the window element that carries the variables (rendered by App.tsx). */
const WINDOW_ID = "win";

/** Panels state plus actions. */
export interface PanelsHandle {
  panels: Panels;
  /** Opens a closed panel or closes an open one. */
  toggle: (name: PanelName) => void;
  /** Opens or closes one panel. */
  set: (name: PanelName, open: boolean) => void;
}

/**
 * Keeps the panels' state and writes the room they take onto `#win` while `active`.
 * Side effect: sets style properties on the `#win` element (and clears them on unmount).
 */
export function usePanels(active: boolean): PanelsHandle {
  const [panels, setPanels] = useState<Panels>({ files: false, terminal: false, mentor: false });

  useEffect(() => {
    const style = document.getElementById(WINDOW_ID)?.style;
    if (!style) return;
    style.setProperty("--lw", active && panels.files ? FILES_WIDTH : NONE);
    style.setProperty("--rw", active && panels.mentor ? MENTOR_WIDTH : NONE);
    style.setProperty("--bw", active && panels.terminal ? TERMINAL_HEIGHT : NONE);
  }, [active, panels]);

  // Leave the window as we found it if the screen ever goes away.
  useEffect(
    () => () => {
      const style = document.getElementById(WINDOW_ID)?.style;
      for (const name of ["--lw", "--rw", "--bw"]) style?.removeProperty(name);
    },
    [],
  );

  const toggle = useCallback((name: PanelName) => setPanels((now) => ({ ...now, [name]: !now[name] })), []);
  const set = useCallback((name: PanelName, open: boolean) => setPanels((now) => ({ ...now, [name]: open })), []);
  return { panels, toggle, set };
}
