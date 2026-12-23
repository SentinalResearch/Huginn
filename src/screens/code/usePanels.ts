/**
 * Code screen: which panels are open around the code (Files left, Terminal bottom, Mentor
 * right), and the room the editor makes for them.
 *
 * As in the mockup's `panels()` script, the room is three CSS variables on the `#win` element
 * (App renders `<div className="win" id="win">`): `--lw`, `--rw` and `--bw`. The design
 * stylesheet (09-code-editor.css) moves `#v-code` and the terminal sheet by them, with a soft
 * transition, so the editor shrinks instead of being covered. Panels open independently.
 *
 * The Terminal panel's height can be dragged (its top edge, see the terminal module's
 * ResizeEdge). The height lives here too, because the editor's `--bw` room must follow it; it is
 * also written as `--term-h`, which app.css gives the panel as its height.
 *
 * The open/closed state lives here and survives screen switches (the screen stays mounted);
 * the variables are only set while the screen is showing, so other screens get the full window.
 */
import { useCallback, useEffect, useRef, useState } from "react";

/** The three panels. */
export type PanelName = "files" | "terminal" | "mentor";

/** Open (true) or closed for each panel. */
export type Panels = Record<PanelName, boolean>;

/** Panel sizes: Files 220 px wide, Mentor 360 px wide, so most of the window stays code; Terminal 208 px tall (until dragged). */
const FILES_WIDTH = "220px";
const MENTOR_WIDTH = "360px";
/** The Terminal panel's normal height, in px (also what a double-click on its edge returns to). */
export const TERMINAL_HEIGHT = 208;
const NONE = "0px";

/** The shortest Terminal panel, in px: its 36 px tab row plus about four lines of output. */
export const TERMINAL_MIN_HEIGHT = 120;
/** Room always left above the Terminal panel for the header and some code, in px. */
const ROOM_ABOVE_TERMINAL = 160;

/** The id of the window element that carries the variables (rendered by App.tsx). */
const WINDOW_ID = "win";

/** Panels state plus actions. */
export interface PanelsHandle {
  panels: Panels;
  /** Opens a closed panel or closes an open one. */
  toggle: (name: PanelName) => void;
  /** Opens or closes one panel. */
  set: (name: PanelName, open: boolean) => void;
  /** "Just the code": closes every panel; with none open, brings back the ones it closed. */
  toggleFocus: () => void;
  /** The Terminal panel's height in px (208 until dragged). */
  terminalHeight: number;
  /** Sets the Terminal panel's height in px; kept between the shortest and what the window allows. */
  setTerminalHeight: (height: number) => void;
}

/**
 * Keeps a wanted Terminal height (px) between `TERMINAL_MIN_HEIGHT` and the window's height
 * minus room for the header and some code. Returns whole pixels. No side effects.
 */
export function clampTerminalHeight(height: number, windowHeight: number): number {
  const tallest = Math.max(TERMINAL_MIN_HEIGHT, windowHeight - ROOM_ABOVE_TERMINAL);
  return Math.round(Math.min(Math.max(height, TERMINAL_MIN_HEIGHT), tallest));
}

/** Every panel closed. */
const NONE_OPEN: Panels = { files: false, terminal: false, mentor: false };

/**
 * What "Just the code" does: with any panel open, close them all and remember which were open;
 * with none open, bring back the remembered ones. No side effects.
 *
 * @returns The panels to show and the ones to remember for next time.
 */
export function focusPanels(now: Panels, remembered: Panels): { panels: Panels; remembered: Panels } {
  const anyOpen = now.files || now.terminal || now.mentor;
  return anyOpen ? { panels: NONE_OPEN, remembered: now } : { panels: remembered, remembered };
}

/**
 * Keeps the panels' state and writes the room they take onto `#win` while `active`.
 * Side effect: sets style properties on the `#win` element (and clears them on unmount).
 */
export function usePanels(active: boolean): PanelsHandle {
  const [panels, setPanels] = useState<Panels>(NONE_OPEN);
  // The panels "Just the code" closed. Files the first time, so the button always does something.
  const remembered = useRef<Panels>({ ...NONE_OPEN, files: true });
  const [terminalHeight, setHeight] = useState(TERMINAL_HEIGHT);

  useEffect(() => {
    const style = document.getElementById(WINDOW_ID)?.style;
    if (!style) return;
    style.setProperty("--lw", active && panels.files ? FILES_WIDTH : NONE);
    style.setProperty("--rw", active && panels.mentor ? MENTOR_WIDTH : NONE);
    style.setProperty("--bw", active && panels.terminal ? `${terminalHeight}px` : NONE);
    style.setProperty("--term-h", `${terminalHeight}px`);
  }, [active, panels, terminalHeight]);

  // Leave the window as we found it if the screen ever goes away.
  useEffect(
    () => () => {
      const style = document.getElementById(WINDOW_ID)?.style;
      for (const name of ["--lw", "--rw", "--bw", "--term-h"]) style?.removeProperty(name);
    },
    [],
  );

  const toggle = useCallback((name: PanelName) => setPanels((now) => ({ ...now, [name]: !now[name] })), []);
  const set = useCallback((name: PanelName, open: boolean) => setPanels((now) => ({ ...now, [name]: open })), []);
  const toggleFocus = useCallback(() => {
    const next = focusPanels(panels, remembered.current);
    remembered.current = next.remembered;
    setPanels(next.panels);
  }, [panels]);
  const setTerminalHeight = useCallback((height: number) => setHeight(clampTerminalHeight(height, window.innerHeight)), []);
  return { panels, toggle, set, toggleFocus, terminalHeight, setTerminalHeight };
}
