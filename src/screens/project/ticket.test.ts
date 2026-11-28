/** Tests for ticket.ts and taskTests.ts: what a ticket shows. */
import { describe, expect, it } from "vitest";
import { milestone, planWith, run, task } from "./fixtures.test-helpers";
import { askAboutTask, connectedTasks, doneWhenLines, fileLines, flowClasses, stepLines, stepsAfterClick } from "./ticket";
import { lineNamesTest, testsForTask } from "./taskTests";

const tests = run([["test_checkin_new_habit", "tests/test_habits.py", false], ["test_save", "tests/test_habits.py", true]]);

describe("ticket", () => {
  it("places the task on the flow from its status", () => {
    expect(flowClasses(task("T", "t"))).toEqual(["fc", "", "", "", ""]);
    expect(flowClasses(task("T", "t", { steps: ["a"] }))).toEqual(["d", "fc", "", "", ""]);
    expect(flowClasses(task("T", "t", { status: "doing" }))).toEqual(["d", "d", "fc", "", ""]);
    expect(flowClasses(task("T", "t", { status: "done" }))).toEqual(["d", "d", "d", "d", "d"]);
  });

  it("ticks done-when lines only when they name a test", () => {
    expect(lineNamesTest("A brand-new habit: test_checkin_new_habit", tests.tests[0])).toBe(true);
    expect(lineNamesTest("Checkin works for a new habit", tests.tests[0])).toBe(true);
    expect(lineNamesTest("A check-in is saved", tests.tests[0])).toBe(false);
    const lines = doneWhenLines(task("T", "t", { doneWhen: ["save works", "checkin new habit", "It is fast"] }), tests);
    expect(lines.map((l) => [l.state, l.note])).toEqual([["ok", ""], ["bad", "test_checkin_new_habit fails"], ["", ""]]);
  });

  it("links tests to a task by file or by a done-when line", () => {
    expect(testsForTask(task("T", "t", { files: ["tests/test_habits.py"] }), tests)).toHaveLength(2);
    expect(testsForTask(task("T", "t", { doneWhen: ["save is done"] }), tests).map((t) => t.name)).toEqual(["test_save"]);
    expect(testsForTask(task("T", "t"), null)).toEqual([]);
  });

  it("ticks steps up to the saved progress and works out a click", () => {
    const t = { ...task("T", "t", { steps: ["a", "b", "c"] }), stepsDone: 1 };
    expect(stepLines(t).map((s) => s.state)).toEqual(["ok", "cur", ""]);
    expect(stepsAfterClick(t, 2)).toBe(3);
    expect(stepsAfterClick(t, 0)).toBe(0);
  });

  it("describes the files, hub first", () => {
    const lines = fileLines(task("T", "t", { files: ["habits.py", "tests/test_habits.py", "main.py"] }), tests, { "habits.py": 12 });
    expect(lines.map((l) => [l.hub, l.about, l.note, l.tone])).toEqual([
      [true, "you change this", "+12", "p"],
      [false, "checks this ticket", "1 fails", "e"],
      [false, "also touched", "", ""],
    ]);
  });

  it("marks data files quieter, as runtime", () => {
    const lines = fileLines(task("T", "t", { files: ["habits.py", "habits.json"] }), null, {});
    expect(lines.map((l) => [l.data, l.about, l.note])).toEqual([
      [false, "you change this", ""],
      [true, "data it uses", "runtime"],
    ]);
  });

  it("connects the tasks before and after, across milestones", () => {
    const plan = planWith([milestone("M-1", "a", [task("T-1", "one")]), milestone("M-2", "b", [task("T-2", "two"), task("T-3", "three")])]);
    expect(connectedTasks(plan, "T-2").map((l) => [l.relation, l.task.id, l.where])).toEqual([["before", "T-1", "M1"], ["after", "T-3", ""]]);
    expect(connectedTasks(plan, "nope")).toEqual([]);
  });
});

describe("askAboutTask", () => {
  it("writes a first question about the task for the Mentor's box", () => {
    const plan = planWith([milestone("M-1", "One", [task("T-1", "Handle a missing file")])]);
    expect(askAboutTask(plan, "T-1")).toContain("T-1, “Handle a missing file”");
  });

  it("is empty for a task that is not in the plan", () => {
    const plan = planWith([milestone("M-1", "One", [])]);
    expect(askAboutTask(plan, "T-9")).toBe("");
  });
});
