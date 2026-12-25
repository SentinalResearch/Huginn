/**
 * Code screen: its keyboard shortcuts, active only while the screen is showing.
 *
 * The keys come from the person's bindings (keyboard module, changed on Settings ▸ Keyboard
 * shortcuts). Out of the box:
 *
 *   ⌘B Files   ⌘` Terminal   ⌘J Mentor   ⇧⌘B just the code   ⌘R run file   ⇧⌘R step through   ⌘U run tests   ⌘S save   ⇧⌘F find in files
 *
 * Fixed here: ⌘P quick open, ⌘\ split the editor, ⌃- Back and ⌃⇧- Forward (as in VS Code on
 * the Mac), a mouse's side buttons for Back and Forward, and Esc, which closes quick open, Find
 * in files or the Commit page.
 *
 * Listens in the capture phase, as App.tsx does, so the keys work even while Monaco has the
 * keyboard (Monaco would otherwise take ⌘B, ⌘J and ⌘U for its own commands). App.tsx also
 * answers ⌘P by bumping `quickOpenSignal`; opening quick open twice is harmless.
 */
import { useEffect, useRef } from "react";
import { CodeAction, ShortcutBindings, actionFor, combo, comboFromEvent, sameCombo } from "../../modules/keyboard";

/** What each key does: one function per rebindable action, plus the fixed keys and Esc. */
export interface CodeKeyActions extends Record<CodeAction, () => void> {
  splitEditor: () => void;
  goBack: () => void;
  goForward: () => void;
  openQuickOpen: () => void;
  /** Esc: returns true when it closed something (then the key is used up). */
  closeSheets: () => boolean;
}

/** ⌘P: quick open, a fixed shortcut (App.tsx owns it everywhere). */
const QUICK_OPEN = combo("p");
/** ⌘\: split the editor, a fixed shortcut. */
const SPLIT_EDITOR = combo("\\");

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
export function useCodeKeys(active: boolean, actions: CodeKeyActions, bindings: ShortcutBindings) {
  // The listener is added once per activation and reads the newest actions and keys through refs.
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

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
      const keys = comboFromEvent(event);
      const fixed = sameCombo(keys, QUICK_OPEN) ? actionsRef.current.openQuickOpen : sameCombo(keys, SPLIT_EDITOR) ? actionsRef.current.splitEditor : null;
      const run = fixed ?? actionFor(keys, bindingsRef.current);
      if (!run) return;
      event.preventDefault();
      event.stopPropagation();
      if (typeof run === "function") run();
      else actionsRef.current[run]();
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
