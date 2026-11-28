/**
 * Project screen: the changes the person can make to the plan from this page, as pure functions.
 *
 * Each function takes a plan and returns a new one (never changing the old one), so React sees
 * the change and ProjectScreen hands the result to `onPlanChange` (App saves project.plan.json
 * and PLAN.md). Used by ProjectScreen.tsx and TicketSheet.tsx; tested in planEdit.test.ts.
 *
 * Step progress: the ticket lets the person tick the mentor's steps. The plan's `Task` type has
 * no field for that yet, so we keep it in an optional `stepsDone` field on the saved task
 * (`parsePlan` keeps unknown fields, so it survives a save and a reload). See TaskWithSteps.
 */
import type { Milestone, Plan, Task } from "../../modules/project_space";
import { currentMilestoneIndex } from "../../modules/project_space";

/** A task with the optional number of suggested steps already ticked (0 when missing). */
export type TaskWithSteps = Task & { stepsDone?: number };

/** What a new task needs; the id and status are filled in by `addTask`. */
export type TaskDraft = Pick<Task, "title" | "what" | "doneWhen" | "steps" | "files" | "learn">;

/** Where a task sits in the plan. */
export interface TaskPlace {
  milestoneIndex: number;
  taskIndex: number;
  task: TaskWithSteps;
}

/** Finds a task by id. Returns null when no task has that id. */
export function findTask(plan: Plan, taskId: string): TaskPlace | null {
  for (let milestoneIndex = 0; milestoneIndex < plan.milestones.length; milestoneIndex++) {
    const taskIndex = plan.milestones[milestoneIndex].tasks.findIndex((t) => t.id === taskId);
    if (taskIndex !== -1) return { milestoneIndex, taskIndex, task: plan.milestones[milestoneIndex].tasks[taskIndex] };
  }
  return null;
}

/** How many steps of a task are ticked, kept between 0 and the number of steps. */
export function stepsDoneOf(task: TaskWithSteps): number {
  const saved = typeof task.stepsDone === "number" ? Math.floor(task.stepsDone) : 0;
  return Math.max(0, Math.min(task.steps.length, saved));
}

/**
 * Sets `doneAt` from the tasks: a milestone whose tasks are all done gets today's date (or keeps
 * the date it already had); one with an open task loses it. A milestone with no tasks is left
 * as it is, because only the person can say when such a milestone is finished.
 */
function withDoneDate(milestone: Milestone, today: Date): Milestone {
  if (milestone.tasks.length === 0) return milestone;
  const allDone = milestone.tasks.every((t) => t.status === "done");
  if (allDone) return milestone.doneAt ? milestone : { ...milestone, doneAt: today.toISOString() };
  if (!milestone.doneAt) return milestone;
  const { doneAt: _dropped, ...open } = milestone;
  return open;
}

/** Applies `change` to one task and refreshes its milestone's done date. Unknown ids change nothing. */
export function updateTask(plan: Plan, taskId: string, change: (task: TaskWithSteps) => TaskWithSteps, today: Date): Plan {
  const place = findTask(plan, taskId);
  if (!place) return plan;
  const milestones = plan.milestones.map((milestone, index) => {
    if (index !== place.milestoneIndex) return milestone;
    const tasks = milestone.tasks.map((task) => (task.id === taskId ? change(task) : task));
    return withDoneDate({ ...milestone, tasks }, today);
  });
  return { ...plan, milestones };
}

/**
 * Marks a task done, or back to "todo" if it was done. Finishing a task also adds what it
 * teaches to `plan.learned` (once each), so "Learned so far" grows as the person works.
 */
export function toggleTaskDone(plan: Plan, taskId: string, today: Date): Plan {
  const place = findTask(plan, taskId);
  if (!place) return plan;
  const finishing = place.task.status !== "done";
  const changed = updateTask(plan, taskId, (task) => ({ ...task, status: finishing ? "done" : "todo" }), today);
  if (!finishing) return changed;
  const learned = [...changed.learned];
  for (const concept of place.task.learn) if (!learned.includes(concept)) learned.push(concept);
  return { ...changed, learned };
}

/** Moves a "todo" task to "doing" (the person opened it in code). Other states stay as they are. */
export function startTask(plan: Plan, taskId: string, today: Date): Plan {
  return updateTask(plan, taskId, (task) => (task.status === "todo" ? { ...task, status: "doing" } : task), today);
}

/** Saves how many suggested steps are ticked (clamped to the number of steps). */
export function setStepsDone(plan: Plan, taskId: string, count: number, today: Date): Plan {
  return updateTask(plan, taskId, (task) => ({ ...task, stepsDone: Math.max(0, Math.min(task.steps.length, count)) }), today);
}

/** The next free task id, "T-<highest number + 1>", counting every task in the plan. */
export function nextTaskId(plan: Plan): string {
  let highest = 0;
  for (const milestone of plan.milestones) {
    for (const task of milestone.tasks) {
      const number = Number(/^T-(\d+)$/.exec(task.id)?.[1] ?? 0);
      if (number > highest) highest = number;
    }
  }
  return `T-${highest + 1}`;
}

/**
 * Adds a new "todo" task at the end of a milestone. The milestone is no longer finished, so it
 * loses its done date. Returns the plan unchanged when the milestone does not exist.
 */
export function addTask(plan: Plan, milestoneIndex: number, draft: TaskDraft, today: Date): Plan {
  if (!plan.milestones[milestoneIndex]) return plan;
  const task: Task = { id: nextTaskId(plan), status: "todo", ...draft };
  const milestones = plan.milestones.map((milestone, index) =>
    index === milestoneIndex ? withDoneDate({ ...milestone, tasks: [...milestone.tasks, task] }, today) : milestone,
  );
  return { ...plan, milestones };
}

/**
 * Adds a new task to the milestone with id `milestoneId`, or to the current milestone when that
 * one is gone (a revision removed it while the model was mapping the task). See `addTask`.
 */
export function addTaskToMilestone(plan: Plan, milestoneId: string | undefined, draft: TaskDraft, today: Date): Plan {
  const index = plan.milestones.findIndex((milestone) => milestone.id === milestoneId);
  return addTask(plan, index === -1 ? currentMilestoneIndex(plan) : index, draft, today);
}
