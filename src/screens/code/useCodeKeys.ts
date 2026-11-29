/**
 * Code screen: its keyboard shortcuts, active only while the screen is showing.
 *
 * The keys come from the person's bindings (keyboard module, changed on Settings ▸ Keyboard
 * shortcuts). Out of the box:
 *
 *   ⌘B Files   ⌘` Terminal   ⌘J Mentor   ⌘R run file   ⌘U run tests   ⌘S save   ⇧⌘F find in files
 *
 * Fixed here: ⌘P quick open, and Esc, which closes quick open, Find in files or the Commit page.
 *
 * Listens in the capture phase, as App.tsx does, so the keys work even while Monaco has the
 * keyboard (Monaco would otherwise take ⌘B, ⌘J and ⌘U for its own commands). App.tsx also
 * answers ⌘P by bumping `quickOpenSignal`; opening quick open twice is harmless.
 */
import { useEffect, useRef } from "react";
import { CodeAction, ShortcutBindings, actionFor, combo, comboFromEvent, sameCombo } from "../../modules/keyboard";

/** What each key does: one function per rebindable action, plus quick open and Esc. */
export interface CodeKeyActions extends Record<CodeAction, () => void> {
  openQuickOpen: () => void;
  /** Esc: returns true when it closed something (then the key is used up). */
  closeSheets: () => boolean;
}

/** ⌘P: quick open, a fixed shortcut (App.tsx owns it everywhere). */
const QUICK_OPEN = combo("p");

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
      const keys = comboFromEvent(event);
      const run = sameCombo(keys, QUICK_OPEN) ? actionsRef.current.openQuickOpen : actionFor(keys, bindingsRef.current);
      if (!run) return;
      event.preventDefault();
      event.stopPropagation();
      if (typeof run === "function") run();
      else actionsRef.current[run]();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);
}
