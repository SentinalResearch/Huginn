/**
 * `editor` module: holds the editor settings (editorSettings.ts) in React state and remembers
 * every change in the window's localStorage, which Tauri keeps between launches.
 *
 * Used once, in App.tsx, so the Settings page and the Code screen share one copy: a change on
 * the Settings page shows in the editor at once.
 */
import { useCallback, useState } from "react";
import { EditorSettings, loadEditorSettings, saveEditorSettings } from "./editorSettings";

/** The settings and a way to change them. */
export interface EditorSettingsHandle {
  settings: EditorSettings;
  /** Changes some settings (the rest stay) and saves them. */
  update: (changes: Partial<EditorSettings>) => void;
}

/** The editor settings, loaded once. Side effect: `update` writes to localStorage. */
export function useEditorSettings(): EditorSettingsHandle {
  const [settings, setSettings] = useState<EditorSettings>(() => loadEditorSettings(localStorage));
  const update = useCallback((changes: Partial<EditorSettings>) => {
    setSettings((now) => {
      const next = { ...now, ...changes };
      saveEditorSettings(localStorage, next);
      return next;
    });
  }, []);
  return { settings, update };
}
