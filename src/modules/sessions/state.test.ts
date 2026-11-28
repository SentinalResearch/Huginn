/** Tests for state.ts. The session store is replaced by a map of what was written. */
import { describe, expect, it, vi } from "vitest";

/** What reached the session store, by "root|key". */
const written = new Map<string, string>();

vi.mock("./api", () => ({
  getStateText: async () => null,
  setStateText: async (root: string, key: string, json: string) => void written.set(`${root}|${key}`, json),
}));

import { flushStateSaves, formatWorked, saveStateSoon } from "./state";

describe("formatWorked", () => {
  it("reads like the mockup's '2 h 10 min'", () => {
    expect(formatWorked(20)).toBe("under a minute");
    expect(formatWorked(45 * 60)).toBe("45 min");
    expect(formatWorked(2 * 3600 + 10 * 60)).toBe("2 h 10 min");
    expect(formatWorked(3600)).toBe("1 h");
  });
});

describe("saving", () => {
  it("writes the newest change a moment later, or at once when flushed", async () => {
    vi.useFakeTimers();
    written.clear();
    saveStateSoon("/p", "planner", ["first"]);
    saveStateSoon("/p", "planner", ["second"]);
    expect(written.size).toBe(0);
    // The app quits (or the project closes) before the moment has passed.
    await flushStateSaves();
    expect(written.get("/p|planner")).toBe('["second"]');
    // Nothing is written twice once the timer would have fired.
    written.clear();
    vi.advanceTimersByTime(1000);
    expect(written.size).toBe(0);
    vi.useRealTimers();
  });

  it("saves the value as it was when saved, not as it is later", async () => {
    written.clear();
    const items = ["a"];
    saveStateSoon("/p", "mentor", items);
    items.push("b");
    await flushStateSaves();
    expect(written.get("/p|mentor")).toBe('["a"]');
  });
});
