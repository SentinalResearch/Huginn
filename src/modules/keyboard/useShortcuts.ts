/**
 * `keyboard` module: the person's shortcut changes in React state, remembered in the window's
 * localStorage. Used once, in App.tsx, so the Settings page and the Code screen share one copy
 * and a change works at once.
 */
import { useCallback, useMemo, useState } from "react";
import type { KeyCombo } from "./keys";
import { CodeAction, ShortcutBindings, ShortcutOverrides, bindingsFrom, loadOverrides, saveOverrides } from "./shortcuts";

/** The keys in use and ways to change them. */
export interface ShortcutsHandle {
  bindings: ShortcutBindings;
  /** Gives `action` new keys (the caller checked `conflictFor` first) and saves. */
  rebind: (action: CodeAction, keys: KeyCombo) => void;
  /** Puts `action` back on its default keys and saves. */
  reset: (action: CodeAction) => void;
  /** True when `action` has been changed from its default. */
  isChanged: (action: CodeAction) => boolean;
}

/** The shortcuts, loaded once. Side effect: changes write to localStorage. */
export function useShortcuts(): ShortcutsHandle {
  const [overrides, setOverrides] = useState<ShortcutOverrides>(() => loadOverrides(localStorage));
  const change = useCallback((next: (now: ShortcutOverrides) => ShortcutOverrides) => {
    setOverrides((now) => {
      const updated = next(now);
      saveOverrides(localStorage, updated);
      return updated;
    });
  }, []);
  const rebind = useCallback((action: CodeAction, keys: KeyCombo) => change((now) => ({ ...now, [action]: keys })), [change]);
  const reset = useCallback(
    (action: CodeAction) =>
      change((now) => {
        const { [action]: _removed, ...rest } = now;
        return rest;
      }),
    [change],
  );
  const bindings = useMemo(() => bindingsFrom(overrides), [overrides]);
  const isChanged = useCallback((action: CodeAction) => overrides[action] !== undefined, [overrides]);
  return { bindings, rebind, reset, isChanged };
}
