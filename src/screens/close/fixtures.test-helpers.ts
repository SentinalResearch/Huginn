/**
 * Close screen: small plans and test runs for the tests in this folder (not used by the app).
 */
import type { TestRun } from "../../modules/checks";
import { Milestone, Plan, Task, emptyPlan } from "../../modules/project_space";

/** A task with empty fields; pass only what the test cares about. */
export function task(id: string, title: string, changes: Partial<Task> = {}): Task {
  return { id, title, what: "", doneWhen: [], steps: [], files: [], learn: [], status: "todo", ...changes };
}

/** A milestone holding `tasks`. */
export function milestone(id: string, name: string, tasks: Task[], changes: Partial<Milestone> = {}): Milestone {
  return { id, name, learn: "", files: [], tasks, ...changes };
}

/** A finished two-milestone budget splitter. */
export function finishedPlan(): Plan {
  return {
    ...emptyPlan("split costs", new Date(2026, 10, 1)),
    title: "Budget splitter",
    learned: ["pytest"],
    milestones: [
      milestone("M-1", "Enter expenses", [task("T-1", "Add people", { status: "done", learn: ["dicts"] })], { doneAt: new Date(2026, 10, 3, 12).toISOString() }),
      milestone("M-2", "Split fairly", [task("T-2", "Equal share", { status: "done", learn: ["functions", "dicts"] })], { doneAt: new Date(2026, 10, 5, 12).toISOString() }),
    ],
  };
}

/** A test run with `passed` passing and `failed` failing tests. */
export function testRun(passed: number, failed: number): TestRun {
  const tests = [
    ...Array.from({ length: passed }, (_, i) => ({ name: `test_ok_${i}`, file: "t.py", passed: true, seconds: 0, message: "" })),
    ...Array.from({ length: failed }, (_, i) => ({ name: `test_bad_${i}`, file: "t.py", passed: false, seconds: 0, message: "x" })),
  ];
  return { tests, passed, failed, ranAt: 0 };
}
