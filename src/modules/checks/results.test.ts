/** Tests for results.ts. They also show what a test run looks like to the screens. */
import { describe, expect, it } from "vitest";
import { errorText, noteOf, toTestRun } from "./results";
import type { TestReport } from "./api";

const report: TestReport = {
  ran: true,
  tests: [
    { name: "test_add_habit", file: "tests/test_habits.py", passed: true, seconds: 0.01, message: "" },
    { name: "test_checkin_new_habit", file: "tests/test_habits.py", passed: false, seconds: 0.0, message: "KeyError: 'read' · line 6" },
  ],
  note: null,
  output: "tests/test_habits.py::test_checkin_new_habit\nKeyError",
};

describe("toTestRun", () => {
  it("counts passed and failed tests", () => {
    const run = toTestRun(report, 1000);
    expect(run).toMatchObject({ passed: 1, failed: 1, ranAt: 1000 });
    expect(run?.output).toContain("KeyError");
  });

  it("is null when pytest could not run", () => {
    expect(toTestRun({ ran: false, tests: [], note: "pytest isn't installed", output: "" }, 1)).toBeNull();
  });

  it("is an empty run when no tests were found", () => {
    expect(toTestRun({ ran: true, tests: [], note: "No tests found yet.", output: "" }, 1)).toMatchObject({ passed: 0, failed: 0 });
  });
});

describe("noteOf and errorText", () => {
  it("turn null into no note and errors into text", () => {
    expect(noteOf(null)).toBeUndefined();
    expect(noteOf("Ruff isn't installed")).toBe("Ruff isn't installed");
    expect(errorText(new Error("boom"))).toBe("boom");
    expect(errorText("plain")).toBe("plain");
  });
});
