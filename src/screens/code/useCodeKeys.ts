/**
 * Code screen: its keyboard shortcuts, active only while the screen is showing.
 *
 *   ⌘B Files   ⌘` Terminal   ⌘J Mentor   ⌘P quick open   ⌘R run file   ⌘U run tests   ⌘S save
 *   Esc closes quick open or the Commit page
 *
 * Listens in the capture phase, as App.tsx does, so the keys work even while Monaco has the
 * keyboard (Monaco would otherwise take ⌘B, ⌘J and ⌘U for its own commands). App.tsx also
 * answers ⌘P by bumping `quickOpenSignal`; opening quick open twice is harmless.
 */
import { useEffect, useRef } from "react";

/** What each key does. */
export interface CodeKeyActions {
  toggleFiles: () => void;
  toggleTerminal: () => void;
  toggleMentor: () => void;
  openQuickOpen: () => void;
  runFile: () => void;
  runTests: () => void;
  save: () => void;
  /** Esc: returns true when it closed something (then the key is used up). */
  closeSheets: () => boolean;
}

/** ⌘ + key (lower case) → the action it runs. */
const COMMAND_KEYS: Record<string, keyof CodeKeyActions> = {
  b: "toggleFiles",
  "`": "toggleTerminal",
  j: "toggleMentor",
  p: "openQuickOpen",
  r: "runFile",
  u: "runTests",
  s: "save",
};

/** Registers the shortcuts while `active`. Side effect: a window keydown listener. */
export function useCodeKeys(active: boolean, actions: CodeKeyActions) {
  // The listener is added once per activation and reads the newest actions through this ref.
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Only swallow Esc when it closed a sheet; otherwise Monaco needs it (to drop ghost text).
        if (actionsRef.current.closeSheets()) event.preventDefault();
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      const action = COMMAND_KEYS[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      actionsRef.current[action]();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);
}
