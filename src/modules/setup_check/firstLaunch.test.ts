/**
 * Tests for firstLaunch.ts: the Setup check opens by itself only once.
 */
import { describe, expect, it } from "vitest";
import { isFirstLaunch, markSetupSeen } from "./firstLaunch";

/** A tiny in-memory stand-in for localStorage. */
function memoryStore() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
}

describe("first launch", () => {
  it("is true until the Setup check has been seen", () => {
    const store = memoryStore();
    expect(isFirstLaunch(store)).toBe(true);
    markSetupSeen(store);
    expect(isFirstLaunch(store)).toBe(false);
  });

  it("treats a broken store as already seen, so the app never gets stuck on setup", () => {
    const broken = { getItem: () => { throw new Error("off"); }, setItem: () => { throw new Error("off"); } };
    expect(isFirstLaunch(broken)).toBe(false);
    expect(() => markSetupSeen(broken)).not.toThrow();
  });
});
