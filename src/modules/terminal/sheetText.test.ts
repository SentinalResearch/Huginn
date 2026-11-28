/** Tests for sheetText.ts and runReading.ts: what the Terminal panel's tabs and lines say. */
import { describe, expect, it } from "vitest";
import type { TestRun } from "../checks";
import { formatSeconds, installCommandFrom, problemLocation, problemsTabCount, sessionLabel, testsTabCount } from "./sheetText";
import { MAX_READING_WORDS, cleanReading, runReadingPrompt } from "./runReading";

const run = (passed: number, failed: number): TestRun => ({
  tests: [
    ...Array.from({ length: passed }, (_, i) => ({ name: `test_ok_${i}`, file: "tests/test_a.py", passed: true, seconds: 0.01, message: "" })),
    ...Array.from({ length: failed }, (_, i) => ({ name: `test_bad_${i}`, file: "tests/test_a.py", passed: false, seconds: 0, message: "KeyError: 'read' · line 6" })),
  ],
  passed,
  failed,
  ranAt: 0,
  output: "KeyError: 'read'",
});

describe("tab counts", () => {
  it("shows failures in red, else the passes, else nothing", () => {
    expect(testsTabCount(run(4, 1))).toEqual({ text: "1", bad: true });
    expect(testsTabCount(run(4, 0))).toEqual({ text: "4", bad: false });
    expect(testsTabCount(run(0, 0))).toBeNull();
    expect(testsTabCount(null)).toBeNull();
  });

  it("counts problems only when there are some", () => {
    expect(problemsTabCount([])).toBeNull();
    expect(problemsTabCount([{ file: "habits.py", line: 16, message: "m", source: "Ruff · hint", severity: "hint" }])).toEqual({ text: "1", bad: false });
  });
});

describe("small labels", () => {
  it("formats like the mockup", () => {
    expect(formatSeconds(0.012)).toBe("0.01s");
    expect(problemLocation({ file: "habits.py", line: 16, message: "", source: "", severity: "hint" })).toBe("habits.py:16");
    expect(sessionLabel("zsh", ".venv")).toBe("zsh · .venv");
    expect(sessionLabel("zsh", undefined)).toBe("zsh");
  });
});

describe("the mentor's reading of a run", () => {
  it("sends the failing tests and their output", () => {
    const [, user] = runReadingPrompt(run(4, 1));
    expect(user.content).toContain("4 passed, 1 failed.");
    expect(user.content).toContain("tests/test_a.py::test_bad_0: KeyError: 'read' · line 6");
    expect(user.content).toContain("Output:\nKeyError: 'read'");
  });

  it("keeps one clean line", () => {
    expect(cleanReading('\n"Mentor read this run: the **missing-list** case from hint 2."\nMore text.')).toBe("the missing-list case from hint 2.");
  });

  it("cuts long answers", () => {
    const long = Array.from({ length: 40 }, () => "word").join(" ");
    expect(cleanReading(long).split(" ")).toHaveLength(MAX_READING_WORDS);
    expect(cleanReading(long).endsWith("…")).toBe(true);
  });
});

describe("installCommandFrom", () => {
  it("installs pytest and Ruff together with the environment's own pip", () => {
    expect(installCommandFrom("pytest isn't installed in .venv. Run: .venv/bin/pip install pytest")).toBe(".venv/bin/pip install pytest ruff");
    expect(installCommandFrom("Ruff isn't installed, so problems aren't checked. Run: python3 -m pip install ruff")).toBe("python3 -m pip install pytest ruff");
  });

  it("offers nothing for other notes", () => {
    expect(installCommandFrom("No tests found yet. pytest runs files named test_*.py.")).toBeNull();
    expect(installCommandFrom(undefined)).toBeNull();
  });
});
