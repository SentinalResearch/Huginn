/** Tests for commandTag.ts: reading the shell's marks and wording the tags. */
import { expect, it } from "vitest";
import { finishedTag, formatDuration, parseShellMark } from "./commandTag";

it("reads the marks zsh prints, and nothing else", () => {
  expect(parseShellMark("start")).toEqual({ kind: "start" });
  expect(parseShellMark("end;127")).toEqual({ kind: "end", exitCode: 127 });
  expect(parseShellMark("end;")).toBeNull();
});

/** Output that says nothing about the result. */
const NOTHING = { tests: null, error: null };

it("says how a command ended", () => {
  expect(finishedTag(0, 20, NOTHING)).toEqual({ text: "✓", tone: "ok" });
  expect(finishedTag(0, 420, NOTHING).text).toBe("✓ 0.4s");
  expect(finishedTag(1, 230, { tests: null, error: "KeyError" })).toEqual({ text: "✕ KeyError · 0.2s", tone: "bad" });
  expect(finishedTag(1, 500, { tests: "1 failed", error: "AssertionError" }).text).toBe("✕ 1 failed · 0.5s");
  expect(finishedTag(0, 500, { tests: "4 passed", error: null }).text).toBe("✓ 4 passed · 0.5s");
  expect(finishedTag(2, 0, NOTHING).text).toBe("✕ exit 2");
  expect(finishedTag(127, 5, NOTHING).text).toBe("✕ not found");
  expect(finishedTag(130, 3200, { tests: null, error: "KeyboardInterrupt" })).toEqual({ text: "stopped · 3.2s", tone: "quiet" });
});

it("writes times short", () => {
  expect([400, 9960, 59600, 125000].map(formatDuration)).toEqual(["0.4s", "10s", "1m 0s", "2m 5s"]);
});
