/**
 * Project screen: in Build mode, tasks tick themselves done when their tests start passing.
 *
 * Why: in Build mode the app is the person's project manager. Each planned task names the
 * pytest tests that prove it in its "Done when" lines (the plan prompt asks for that). When a
 * test run makes all of a task's named tests pass, the task is done, without the person going
 * to the Project page to tick it. Learn mode never does this: there the person ticks tasks
 * themselves, as part of checking their own work.
 *
 * Rules a reader can check by eye:
 *   1. Only the tests a task's "Done when" lines name count (taskTests.ts `testsForLine`).
 *      Sharing a test file is not enough: one file usually tests several tasks.
 *   2. Every one of those tests passed in this run, and there is at least one.
 *   3. It only happens when that changes: the same tests did not all pass in the previous run.
 *      So a task the person unticks stays unticked until its tests fail and pass again.
 *      (The first run after the app starts has no previous run, so it catches up.)
 *
 * Pure; tested in autoDone.test.ts. ProjectScreen.tsx calls it after each test run.
 */
import type { TestRun } from "../../modules/checks";
import type { Plan, Task } from "../../modules/project_space";
import { testsForLine } from "./taskTests";

/** True when every test the task's "Done when" lines name passed in `run`, and it names at least one. */
function allNamedTestsPass(task: Task, run: TestRun | null): boolean {
  if (!run) return false;
  const named = task.doneWhen.flatMap((line) => testsForLine(line, run));
  return named.length > 0 && named.every((test) => test.passed);
}

/**
 * The ids of the tasks this run finished, by the rules above.
 *
 * @param plan The plan as it is now.
 * @param previous The run before this one, or null when this is the first since the app started.
 * @param current The run that just finished.
 * @returns Task ids, in plan order; [] in Learn mode.
 */
export function tasksFinishedByTests(plan: Plan, previous: TestRun | null, current: TestRun): string[] {
  if (plan.mode !== "build") return [];
  return plan.milestones
    .flatMap((milestone) => milestone.tasks)
    .filter((task) => task.status !== "done" && allNamedTestsPass(task, current) && !allNamedTestsPass(task, previous))
    .map((task) => task.id);
}
