/** Tests for testStatus.ts: how a pytest run shows up on the map. */
import { describe, expect, it } from "vitest";
import { failuresIn, placeOf, statusOf, testDot } from "./testStatus";
import { habitMap, habitRun } from "./fixtures.test-helpers";

const byId = (id: string) => habitMap.functions.find((f) => f.id === id)!;

describe("statusOf", () => {
  it("counts the tests of a function", () => {
    expect(statusOf(habitMap, byId("habits.py::add_checkin"), habitRun)).toEqual({ dot: "bad", label: "1 of 2 fails" });
    expect(statusOf(habitMap, byId("habits.py::add_habit"), habitRun)).toEqual({ dot: "ok", label: "1 test passes" });
    expect(statusOf(habitMap, byId("main.py::cli"), habitRun)).toEqual({ dot: "none", label: "no tests yet" });
  });

  it("says when tests have not run", () => {
    expect(statusOf(habitMap, byId("habits.py::add_habit"), null).label).toBe("tests not run yet");
    expect(testDot(byId("tests/test_habits.py::test_add_habit"), null)).toBe("none");
  });

  it("counts a parametrized test as failing when one case fails", () => {
    const run = { ...habitRun, tests: [{ name: "test_add_habit[1]", file: "tests/test_habits.py", passed: false, seconds: 0, message: "x" }] };
    expect(testDot(byId("tests/test_habits.py::test_add_habit"), run)).toBe("bad");
  });
});

describe("failuresIn", () => {
  it("marks the line where a test broke", () => {
    expect(failuresIn(byId("habits.py::add_checkin"), habitRun)).toEqual([{ line: 20, reason: "KeyError: 'run'", test: "test_checkin_new_habit" }]);
    expect(failuresIn(byId("storage.py::save"), habitRun)).toEqual([]);
  });

  it("reads both message forms from the checks module", () => {
    const base = { name: "t", file: "tests/test_x.py", passed: false, seconds: 0 };
    expect(placeOf({ ...base, message: "AssertionError · line 6" })).toEqual({ file: "tests/test_x.py", line: 6, reason: "AssertionError" });
    expect(placeOf({ ...base, message: "KeyError: 'a' · habits.py:16" })).toEqual({ file: "habits.py", line: 16, reason: "KeyError: 'a'" });
    expect(placeOf({ ...base, message: "skipped" })).toBeNull();
  });
});
