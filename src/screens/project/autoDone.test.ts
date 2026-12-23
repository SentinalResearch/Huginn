/** Tests for autoDone.ts: in Build mode, tasks tick themselves done when their tests start passing. */
import { describe, expect, it } from "vitest";
import { tasksFinishedByTests } from "./autoDone";
import { milestone, planWith, run, task } from "./fixtures.test-helpers";

/** T-1 names one test, T-2 names two, T-3 names none (only shares the file). */
function plan(mode: "build" | "learn" = "build") {
  return {
    ...planWith([
      milestone("M-1", "Habits", [
        task("T-1", "Add", { doneWhen: ["test_add_habit: add then list shows it"], files: ["tests/test_habits.py"] }),
        task("T-2", "Check in", { doneWhen: ["test_checkin: saves today", "test_checkin_twice: no duplicate"] }),
        task("T-3", "Polish", { files: ["tests/test_habits.py"] }),
      ]),
    ]),
    mode,
  };
}

const file = "tests/test_habits.py";

describe("tasksFinishedByTests", () => {
  it("finishes a task when every test its Done when lines name passes", () => {
    const now = run([["test_add_habit", file, true], ["test_checkin", file, true], ["test_checkin_twice", file, false]]);
    expect(tasksFinishedByTests(plan(), null, now)).toEqual(["T-1"]);
  });

  it("never finishes a task that only shares a test file", () => {
    const now = run([["test_add_habit", file, true], ["test_checkin", file, true], ["test_checkin_twice", file, true]]);
    expect(tasksFinishedByTests(plan(), null, now)).toEqual(["T-1", "T-2"]);
  });

  it("acts only when the tests start passing, so an untick by hand sticks", () => {
    const passing = run([["test_add_habit", file, true]]);
    const failing = run([["test_add_habit", file, false]]);
    expect(tasksFinishedByTests(plan(), passing, passing)).toEqual([]);
    expect(tasksFinishedByTests(plan(), failing, passing)).toEqual(["T-1"]);
  });

  it("leaves finished tasks and Learn mode alone", () => {
    const passing = run([["test_add_habit", file, true]]);
    const done = plan();
    done.milestones[0].tasks[0].status = "done";
    expect(tasksFinishedByTests(done, null, passing)).toEqual([]);
    expect(tasksFinishedByTests(plan("learn"), null, passing)).toEqual([]);
  });
});
