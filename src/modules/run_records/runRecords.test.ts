/** Tests for runRecords.ts: what the Mentor is shown of the terminal. */
import { describe, expect, it } from "vitest";
import { MAX_RECORD_CHARS, MAX_RECORD_LINES, joinWrappedRows, recentOutput } from "./runRecords";

describe("recentOutput", () => {
  it("keeps a traceback and drops the blank tail", () => {
    const lines = ["$ python tracker.py", "Traceback (most recent call last):", '  File "tracker.py", line 9', "KeyError: 'walk'", "$ ", "", ""];
    expect(recentOutput(lines)).toBe("$ python tracker.py\nTraceback (most recent call last):\n  File \"tracker.py\", line 9\nKeyError: 'walk'\n$");
  });

  it("is empty for an empty terminal", () => {
    expect(recentOutput(["", "  ", ""])).toBe("");
  });

  it("keeps only the newest lines, and says older ones were cut", () => {
    const lines = Array.from({ length: MAX_RECORD_LINES + 5 }, (_, i) => `line ${i}`);
    const out = recentOutput(lines).split("\n");
    expect(out[0]).toContain("older output not shown");
    expect(out[out.length - 1]).toBe(`line ${MAX_RECORD_LINES + 4}`);
    expect(out).toHaveLength(MAX_RECORD_LINES + 1);
  });

  it("stays under the character limit, starting at a whole line", () => {
    const lines = Array.from({ length: 10 }, (_, i) => `${i}`.repeat(500));
    const out = recentOutput(lines);
    expect(out.length).toBeLessThanOrEqual(MAX_RECORD_CHARS + 40);
    expect(out.split("\n")[1]).toMatch(/^(\d)\1+$/);
  });
});

describe("joinWrappedRows", () => {
  it("joins rows the terminal wrapped", () => {
    expect(joinWrappedRows([{ text: "KeyError: 'w", wrapped: false }, { text: "alk'", wrapped: true }, { text: "$", wrapped: false }])).toEqual(["KeyError: 'walk'", "$"]);
  });
});
