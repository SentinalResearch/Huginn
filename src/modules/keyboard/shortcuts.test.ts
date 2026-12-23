/** Tests for shortcuts.ts: defaults, changes, clashes and saving. */
import { describe, expect, it } from "vitest";
import { combo } from "./keys";
import { SHORTCUTS_KEY, actionFor, bindingsFrom, conflictFor, loadOverrides, saveOverrides } from "./shortcuts";

/** Helper: a Storage backed by a plain object. */
function fakeStorage(initial: Record<string, string> = {}): Storage {
  const data = { ...initial };
  return {
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => void (data[key] = value),
    removeItem: (key) => void delete data[key],
    clear: () => undefined,
    key: () => null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

describe("shortcuts", () => {
  it("uses the defaults until changed, and finds the action for a key", () => {
    const bindings = bindingsFrom({});
    expect(actionFor(combo("shift+f"), bindings)).toBe("findInFiles");
    expect(actionFor(combo("u"), bindingsFrom({ runTests: combo("t") }))).toBeNull();
    expect(actionFor(combo("t"), bindingsFrom({ runTests: combo("t") }))).toBe("runTests");
  });

  it("refuses keys another action, the app or Monaco already uses", () => {
    const bindings = bindingsFrom({});
    expect(conflictFor(combo("s"), "runTests", bindings)).toMatch(/Save the file/);
    expect(conflictFor(combo("p"), "runTests", bindings)).toMatch(/Quick open/);
    expect(conflictFor(combo("c"), "runTests", bindings)).toMatch(/kept/);
    expect(conflictFor(combo("u"), "runTests", bindings)).toBeNull(); // Its own keys.
    expect(conflictFor(combo("t"), "runTests", bindings)).toBeNull();
  });

  it("saves changes and reads them back, dropping broken or clashing ones", () => {
    const storage = fakeStorage();
    saveOverrides(storage, { save: combo("k"), runFile: combo("s") }); // A swap through a free key.
    expect(loadOverrides(storage)).toEqual({ save: combo("k"), runFile: combo("s") });
    const broken = fakeStorage({ [SHORTCUTS_KEY]: JSON.stringify({ runTests: { key: "p", shift: false, alt: false }, toggleFiles: "b", nope: combo("y") }) });
    expect(loadOverrides(broken)).toEqual({});
    expect(loadOverrides(fakeStorage({ [SHORTCUTS_KEY]: "{" }))).toEqual({});
  });
});
