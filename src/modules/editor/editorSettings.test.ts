/** Tests for editorSettings.ts: defaults, saving, and what happens to odd saved values. */
import { describe, expect, it } from "vitest";
import { DEFAULT_EDITOR_SETTINGS, EDITOR_SETTINGS_KEY, loadEditorSettings, nextZoom, saveEditorSettings } from "./editorSettings";

/** Helper: a Storage backed by a plain object. */
function fakeStorage(initial: Record<string, string> = {}): Storage {
  const data = { ...initial };
  return {
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => void (data[key] = value),
    removeItem: (key) => void delete data[key],
    clear: () => Object.keys(data).forEach((key) => delete data[key]),
    key: (index) => Object.keys(data)[index] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

describe("editor settings", () => {
  it("starts with the defaults and remembers changes", () => {
    const storage = fakeStorage();
    expect(loadEditorSettings(storage)).toEqual(DEFAULT_EDITOR_SETTINGS);
    const changed = { ...DEFAULT_EDITOR_SETTINGS, fontSize: 16, wordWrap: true, formatOnSave: false };
    saveEditorSettings(storage, changed);
    expect(loadEditorSettings(storage)).toEqual(changed);
  });

  it("replaces broken or unknown saved values with the defaults", () => {
    expect(loadEditorSettings(fakeStorage({ [EDITOR_SETTINGS_KEY]: "not json" }))).toEqual(DEFAULT_EDITOR_SETTINGS);
    const odd = fakeStorage({ [EDITOR_SETTINGS_KEY]: JSON.stringify({ fontSize: 99, tabSize: "4", wordWrap: "yes", zoom: 1.25 }) });
    expect(loadEditorSettings(odd)).toEqual({ ...DEFAULT_EDITOR_SETTINGS, zoom: 1.25 });
  });

  it("zooms in and out by steps, and ⌘0 goes back to 100 %", () => {
    expect(nextZoom(1, 1)).toBe(1.1);
    expect(nextZoom(1, -1)).toBe(0.9);
    expect(nextZoom(1.5, 1)).toBe(1.5);
    expect(nextZoom(0.8, -1)).toBe(0.8);
    expect(nextZoom(1.25, 0)).toBe(1);
  });
});
