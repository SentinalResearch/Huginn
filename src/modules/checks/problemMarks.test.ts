/** Tests for problemMarks.ts: Ruff problems as editor squiggles. */
import { describe, expect, it } from "vitest";
import { problemMarks } from "./problemMarks";
import type { Problem } from "./types";

const UNUSED: Problem = { file: "habits.py", line: 1, column: 8, endLine: 1, endColumn: 10, code: "F401", message: "`os` imported but unused", source: "Ruff · warning", severity: "warning" };

describe("problemMarks", () => {
  it("marks exactly the range Ruff reported, in this file only", () => {
    const marks = problemMarks([UNUSED, { ...UNUSED, file: "other.py" }], "habits.py");
    expect(marks).toEqual([
      { startLineNumber: 1, startColumn: 8, endLineNumber: 1, endColumn: 10, severity: "Warning", message: "`os` imported but unused", source: "Ruff", code: "F401" },
    ]);
  });

  it("style hints are a quiet Info line and syntax errors are errors", () => {
    expect(problemMarks([{ ...UNUSED, severity: "hint" }], "habits.py")[0].severity).toBe("Info");
    expect(problemMarks([{ ...UNUSED, severity: "error", code: null }], "habits.py")[0]).toMatchObject({ severity: "Error", code: undefined });
  });

  it("an empty or missing range still covers one character", () => {
    const old: Problem = { file: "habits.py", line: 3, message: "x", source: "Ruff · hint", severity: "hint" };
    expect(problemMarks([old], "habits.py")[0]).toMatchObject({ startLineNumber: 3, startColumn: 1, endLineNumber: 3, endColumn: 2 });
  });
});
