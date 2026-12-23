/**
 * `editor` module: the person's editor settings (font size, tab size, word wrap, zoom, format on
 * save), with their allowed values, defaults, and how they are remembered.
 *
 * Pure apart from the `Storage` passed in (the window's localStorage in the app, a fake in
 * editorSettings.test.ts), so a broken or old saved value can never break the editor: anything
 * not in the allowed lists falls back to its default. Shown on the Settings page by
 * EditorSettingsSection.tsx; App.tsx holds the state (useEditorSettings.ts) and passes it on.
 */

/** Everything the person can set about the editor. */
export interface EditorSettings {
  /** Code font size in px. Lines are twice as tall (the mockup's 14 px on 28 px lines). */
  fontSize: number;
  /** Spaces per indent level for new lines. Files that already indent differently keep theirs. */
  tabSize: number;
  /** True: long lines wrap at the window edge instead of scrolling sideways. */
  wordWrap: boolean;
  /** The whole window's zoom, 1 = 100 %. ⌘= ⌘- ⌘0 change it too. */
  zoom: number;
  /** True: Python files are formatted with Ruff each time they are saved. */
  formatOnSave: boolean;
}

/** The allowed values, in the order the Settings page shows them. */
export const FONT_SIZES = [12, 13, 14, 16, 18, 20];
export const TAB_SIZES = [2, 4, 8];
export const ZOOMS = [0.8, 0.9, 1, 1.1, 1.25, 1.5];

/** What a new install starts with: the mockup's look and the Python standard (PEP 8) indent. */
export const DEFAULT_EDITOR_SETTINGS: EditorSettings = { fontSize: 14, tabSize: 4, wordWrap: false, zoom: 1, formatOnSave: true };

/** localStorage key. Versioned so a future format change can start fresh. */
export const EDITOR_SETTINGS_KEY = "learn-editor.editor-settings.v1";

/** `value` when it is one of `allowed`, otherwise `fallback`. */
function oneOf<T>(value: unknown, allowed: T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Reads the saved settings; missing, broken or unknown values become the defaults. */
export function loadEditorSettings(storage: Storage): EditorSettings {
  let saved: Partial<Record<keyof EditorSettings, unknown>> = {};
  try {
    saved = JSON.parse(storage.getItem(EDITOR_SETTINGS_KEY) ?? "{}") ?? {};
  } catch {
    saved = {};
  }
  const d = DEFAULT_EDITOR_SETTINGS;
  return {
    fontSize: oneOf(saved.fontSize, FONT_SIZES, d.fontSize),
    tabSize: oneOf(saved.tabSize, TAB_SIZES, d.tabSize),
    wordWrap: typeof saved.wordWrap === "boolean" ? saved.wordWrap : d.wordWrap,
    zoom: oneOf(saved.zoom, ZOOMS, d.zoom),
    formatOnSave: typeof saved.formatOnSave === "boolean" ? saved.formatOnSave : d.formatOnSave,
  };
}

/** Remembers `settings`. Side effect: writes to `storage`. */
export function saveEditorSettings(storage: Storage, settings: EditorSettings): void {
  storage.setItem(EDITOR_SETTINGS_KEY, JSON.stringify(settings));
}

/**
 * The next zoom step for ⌘= (`direction` 1), ⌘- (-1) or ⌘0 (0, back to 100 %). Stays at the
 * ends of `ZOOMS`. A zoom between steps moves to the nearest step in that direction.
 */
export function nextZoom(zoom: number, direction: 1 | -1 | 0): number {
  if (direction === 0) return 1;
  const steps = direction === 1 ? ZOOMS.filter((step) => step > zoom) : ZOOMS.filter((step) => step < zoom).reverse();
  return steps[0] ?? zoom;
}
