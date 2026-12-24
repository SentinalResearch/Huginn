/** Tests for outputMarks.ts, with lines copied from real Python, pytest and shell output. */
import { describe, expect, it } from "vitest";
import { errorNameIn, outputMarks, testResultIn } from "./outputMarks";

const ROOT = "/Users/sam/habit-tracker";
/** Each mark as "kind:text", which reads better than positions. */
const read = (line: string) => outputMarks(line, ROOT).map((m) => `${m.kind}:${line.slice(m.start, m.end)}`);

describe("a Python traceback", () => {
  it("links the person's own lines and greys out library lines", () => {
    const own = `  File "${ROOT}/habits.py", line 12, in load_habits`;
    expect(outputMarks(own, ROOT)[0].target).toEqual({ file: "habits.py", line: 12 });
    expect(read(own)).toEqual([`place:${ROOT}/habits.py", line 12`]);
    expect(read(`  File "${ROOT}/.venv/lib/python3.12/site-packages/x.py", line 3, in y`)[0]).toMatch(/^library:/);
    expect(read('  File "/opt/homebrew/lib/python3.12/json/decoder.py", line 355, in decode')[0]).toMatch(/^library:/);
    expect(read('  File "<stdin>", line 1, in <module>')[0]).toMatch(/^library:/);
  });

  it("tags the error's name and reds the rest of the frame", () => {
    expect(read("Traceback (most recent call last):")).toEqual(["error:Traceback (most recent call last):"]);
    expect(read("    ~~~~~^^^^^^^^")).toEqual(["error:~~~~~^^^^^^^^"]);
    expect(read("KeyError: 'walk'")).toEqual(["error-tag:KeyError"]);
    expect(read("json.decoder.JSONDecodeError: Expecting value: line 1")).toEqual(["error-tag:json.decoder.JSONDecodeError"]);
    expect(read("KeyboardInterrupt")).toEqual(["error-tag:KeyboardInterrupt"]);
  });

  it("gives the short error name, for the command's tag", () => {
    expect(errorNameIn("json.decoder.JSONDecodeError: Expecting value")).toBe("JSONDecodeError");
    expect(errorNameIn("E       AssertionError: assert 1 == 2")).toBe("AssertionError");
    expect(errorNameIn("No Error here")).toBeNull();
  });
});

describe("pytest and other tools", () => {
  it("tags results and counts", () => {
    expect(read("tests/test_habits.py::test_streak FAILED [ 50%]")).toEqual(["error-tag:FAILED"]);
    expect(read("===== 1 failed, 4 passed, 2 warnings in 0.03s =====")).toEqual(["error-tag:1 failed", "ok-tag:4 passed", "warning-tag:2 warnings"]);
  });

  it("gives pytest's result, for the command's tag", () => {
    expect(testResultIn("==== 1 failed, 4 passed in 0.03s ====")).toBe("1 failed");
    expect(testResultIn("4 passed, 1 warning in 0.03s")).toBe("4 passed");
    expect(testResultIn("4 passed the exam")).toBeNull();
  });

  it("links places written as file:line", () => {
    expect(outputMarks("tests/test_habits.py:9: AssertionError", ROOT)[0].target).toEqual({ file: "tests/test_habits.py", line: 9 });
    expect(read("habits.py:4: DeprecationWarning: old")).toEqual(["place:habits.py:4", "warning-tag:DeprecationWarning"]);
    expect(read("/usr/lib/python3/ast.py:50: x")).toEqual([]);
  });

  it("tags log levels and reds the shell's own complaints", () => {
    expect(read("2026-12-24 10:00:01 WARNING disk nearly full")).toEqual(["warning-tag:WARNING"]);
    expect(read("INFO:root:started")).toEqual(["info-tag:INFO"]);
    expect(read("zsh: command not found: pyton")).toEqual(["error:zsh: command not found: pyton"]);
  });

  it("leaves ordinary output alone", () => {
    for (const line of ["", "walk: 3 days", "There was an error in your thinking", "Info about habits: 3", "http://localhost:8000", "3 + 4 = 7  →  tokens: [3, 4, -1]", "10 passed the exam"]) expect(read(line), line).toEqual([]);
  });
});
