/**
 * Code screen: its keyboard shortcuts, active only while the screen is showing.
 *
 *   ⌘B Files   ⌘` Terminal   ⌘J Mentor   ⌘P quick open   ⌘R run file   ⌘U run tests   ⌘S save
 *   ⌘\ split the editor   ⌃- Back   ⌃⇧- Forward (as in VS Code on the Mac)
 *   Esc closes quick open or the Commit page
 *   A mouse's side buttons go Back and Forward too.
 *
 * Listens in the capture phase, as App.tsx does, so the keys work even while Monaco has the
 * keyboard (Monaco would otherwise take ⌘B, ⌘J and ⌘U for its own commands). App.tsx also
 * answers ⌘P by bumping `quickOpenSignal`; opening quick open twice is harmless.
 */
import { useEffect, useRef } from "react";

/** What each key does. */
export interface CodeKeyActions {
  splitEditor: () => void;
  goBack: () => void;
  goForward: () => void;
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
  "\\": "splitEditor",
};

/** MouseEvent.button numbers of a mouse's side buttons ("back" and "forward" in browsers). */
const MOUSE_BACK_BUTTON = 3;
const MOUSE_FORWARD_BUTTON = 4;

/**
 * ⌃- and ⌃⇧- (Back and Forward), checked by the key's place on the keyboard (`code`), since
 * with Shift held `key` is "_" instead of "-". Returns the action, or null for other keys.
 */
function navigationKey(event: KeyboardEvent): "goBack" | "goForward" | null {
  if (!event.ctrlKey || event.metaKey || event.altKey || event.code !== "Minus") return null;
  return event.shiftKey ? "goForward" : "goBack";
}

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
      const navigation = navigationKey(event);
      if (navigation) {
        event.preventDefault();
        event.stopPropagation();
        actionsRef.current[navigation]();
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      const action = COMMAND_KEYS[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      actionsRef.current[action]();
    };
    const onMouse = (event: MouseEvent) => {
      if (event.button === MOUSE_BACK_BUTTON) actionsRef.current.goBack();
      else if (event.button === MOUSE_FORWARD_BUTTON) actionsRef.current.goForward();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mouseup", onMouse, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mouseup", onMouse, true);
    };
  }, [active]);
}
