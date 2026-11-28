/**
 * Project screen: small plans and test runs for the tests in this folder (not used by the app).
 * One place to build them keeps each test short and shows the plan's shape at a glance.
 */
import type { TestResult, TestRun } from "../../modules/checks";
import { Milestone, Plan, Task, emptyPlan } from "../../modules/project_space";

/** A task with sensible empty fields; pass only what the test cares about. */
export function task(id: string, title: string, changes: Partial<Task> = {}): Task {
  return { id, title, what: "", doneWhen: [], steps: [], files: [], learn: [], status: "todo", ...changes };
}

/** A milestone holding `tasks`. */
export function milestone(id: string, name: string, tasks: Task[], changes: Partial<Milestone> = {}): Milestone {
  return { id, name, learn: "", files: [], tasks, ...changes };
}

/** A plan with these milestones and nothing else. */
export function planWith(milestones: Milestone[]): Plan {
  return { ...emptyPlan("an idea", new Date(2026, 10, 1)), title: "Habit tracker", milestones };
}

/** A test run from [name, file, passed] triples. */
export function run(results: [string, string, boolean][]): TestRun {
  const tests: TestResult[] = results.map(([name, file, passed]) => ({ name, file, passed, seconds: 0.1, message: passed ? "" : "boom" }));
  return { tests, passed: tests.filter((t) => t.passed).length, failed: tests.filter((t) => !t.passed).length, ranAt: 0 };
}
