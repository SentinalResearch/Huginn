/** Tests for context.ts: what the Mentor is told besides the open file. */
import { describe, expect, it } from "vitest";
import { emptyPlan } from "../project_space";
import { baseName, refLabel, taskLine, terminalSummary } from "./context";

describe("terminalSummary", () => {
  it("lists failed tests and problems, errors first", () => {
    const summary = terminalSummary({
      tests: {
        passed: 4,
        failed: 1,
        ranAt: 0,
        tests: [
          { name: "test_add", file: "tests/test_habits.py", passed: true, seconds: 0, message: "" },
          { name: "test_checkin_new_habit", file: "tests/test_habits.py", passed: false, seconds: 0, message: "KeyError: 'read'" },
        ],
      },
      problems: [
        { file: "habits.py", line: 3, message: "unused import", source: "Ruff", severity: "hint" },
        { file: "habits.py", line: 9, message: "undefined name", source: "Ruff", severity: "error" },
      ],
    });
    expect(summary.split("\n")).toEqual([
      "pytest: 4 passed, 1 failed",
      "FAILED tests/test_habits.py::test_checkin_new_habit: KeyError: 'read'",
      "habits.py:9 error: undefined name (Ruff)",
      "habits.py:3 hint: unused import (Ruff)",
    ]);
  });

  it("is empty when nothing ran or everything is fine", () => {
    expect(terminalSummary(undefined)).toBe("");
    expect(terminalSummary({ tests: null, problems: [] })).toBe("");
    expect(terminalSummary({ tests: { tests: [], passed: 3, failed: 0, ranAt: 0 }, problems: [] })).toBe("");
  });
});

describe("taskLine, refLabel and baseName", () => {
  it("names the current task", () => {
    const plan = emptyPlan("", new Date(0));
    expect(taskLine(plan)).toBe("");
    plan.milestones = [{ id: "m", name: "M", learn: "", files: [], tasks: [{ id: "T-7", title: "Check in", what: "Save today", doneWhen: [], steps: [], files: [], learn: [], status: "doing" }] }];
    expect(taskLine(plan)).toBe("T-7 Check in: Save today");
  });

  it("makes the question chip", () => {
    expect(refLabel({ fileName: "habits.py", language: "Python", code: "", cursorLine: 16 })).toBe("habits.py:16");
    expect(refLabel({ fileName: "habits.py", language: "Python", code: "" })).toBe("habits.py");
    expect(refLabel(null)).toBe("");
    expect(baseName("/a/b/habits.py")).toBe("habits.py");
  });
});
