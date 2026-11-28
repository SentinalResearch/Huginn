/** Tests for planEdit.ts: the plan changes made from the Project page. */
import { describe, expect, it } from "vitest";
import { milestone, planWith, task } from "./fixtures.test-helpers";
import { addTask, addTaskToMilestone, findTask, nextTaskId, setStepsDone, startTask, stepsDoneOf, toggleTaskDone } from "./planEdit";

const today = new Date(2026, 10, 27, 12);

/** Two milestones: the first has one open and one done task, the second one task with steps. */
function twoTaskPlan() {
  return planWith([
    milestone("M-1", "Add habits", [task("T-1", "Add", { learn: ["dicts"] }), task("T-2", "List", { status: "done" })]),
    milestone("M-2", "Check in", [task("T-3", "Save", { steps: ["a", "b", "c"] })]),
  ]);
}

describe("project plan edits", () => {
  it("finds a task and where it sits", () => {
    const place = findTask(twoTaskPlan(), "T-3");
    expect(place?.milestoneIndex).toBe(1);
    expect(place?.taskIndex).toBe(0);
    expect(findTask(twoTaskPlan(), "T-99")).toBeNull();
  });

  it("finishing the last open task finishes the milestone and records what it taught", () => {
    const next = toggleTaskDone(twoTaskPlan(), "T-1", today);
    expect(next.milestones[0].doneAt).toBe(today.toISOString());
    expect(next.learned).toEqual(["dicts"]);
  });

  it("re-opening a task takes the milestone's done date away", () => {
    const done = toggleTaskDone(twoTaskPlan(), "T-1", today);
    const reopened = toggleTaskDone(done, "T-1", today);
    expect(reopened.milestones[0].tasks[0].status).toBe("todo");
    expect(reopened.milestones[0].doneAt).toBeUndefined();
  });

  it("opening in code moves only a todo task to doing", () => {
    expect(findTask(startTask(twoTaskPlan(), "T-1", today), "T-1")?.task.status).toBe("doing");
    expect(findTask(startTask(twoTaskPlan(), "T-2", today), "T-2")?.task.status).toBe("done");
  });

  it("keeps ticked steps between 0 and the number of steps", () => {
    const plan = setStepsDone(twoTaskPlan(), "T-3", 9, today);
    expect(findTask(plan, "T-3")?.task.stepsDone).toBe(3);
    expect(stepsDoneOf({ ...task("x", "x", { steps: ["a"] }), stepsDone: -2 })).toBe(0);
  });

  it("adds a task with the next free id to a milestone", () => {
    expect(nextTaskId(twoTaskPlan())).toBe("T-4");
    const draft = { title: "Count streaks", what: "", doneWhen: [], steps: [], files: [], learn: [] };
    const done = toggleTaskDone(twoTaskPlan(), "T-1", today);
    const plan = addTask(done, 0, draft, today);
    expect(plan.milestones[0].tasks.at(-1)).toMatchObject({ id: "T-4", title: "Count streaks", status: "todo" });
    expect(plan.milestones[0].doneAt).toBeUndefined();
    expect(addTask(done, 5, draft, today)).toBe(done);
  });

  it("adds a mapped task to its milestone by id, or to the current one if that milestone is gone", () => {
    const draft = { title: "Count streaks", what: "", doneWhen: [], steps: [], files: [], learn: [] };
    expect(addTaskToMilestone(twoTaskPlan(), "M-2", draft, today).milestones[1].tasks.at(-1)?.title).toBe("Count streaks");
    expect(addTaskToMilestone(twoTaskPlan(), "M-9", draft, today).milestones[0].tasks.at(-1)?.title).toBe("Count streaks");
  });
});
