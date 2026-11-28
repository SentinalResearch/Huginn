/**
 * `project_space` module: keeps an unsaved plan revision when the saved plan changes under it.
 *
 * The Plan screen holds a draft: the saved plan plus changes the person asked the planner for,
 * not yet saved with "Save changes". Meanwhile the saved plan can change elsewhere: a task
 * ticked on the Project page, a task added there, notes. Replacing the draft with the saved plan
 * lost the revision; saving the draft as it was would undo the other edits. So this is a
 * three-way merge, like git's:
 *
 *   base   the saved plan the draft started from
 *   draft  base + the revision (milestones, tasks, wording)
 *   latest base + edits made elsewhere (progress, new tasks, notes)
 *
 * The result is the draft's shape with the latest progress: each task's status, ticked steps
 * and tag; milestone done dates; tasks added since base; notes, learned and backlog. A task the
 * revision removed stays removed, unless it was finished meanwhile (finished work stays).
 *
 * Used by the Plan screen (PlanScreen.tsx). Pure functions only; tested in planRebase.test.ts.
 */
import type { Milestone, Plan, Task } from "./plan";

/** True when `draft` differs from the saved plan it started from (`base`), i.e. there is something to save. */
export function hasUnsavedChanges(draft: Plan | null, base: Plan | null): boolean {
  if (!draft) return false;
  return JSON.stringify(draft) !== JSON.stringify(base);
}

/** Every task in a plan, by id. */
function tasksById(plan: Plan): Map<string, Task> {
  return new Map(plan.milestones.flatMap((milestone) => milestone.tasks.map((task) => [task.id, task] as const)));
}

/** The task as the draft has it, with the progress fields the latest plan has for it. */
function withLatestProgress(task: Task, latest: Task | undefined): Task {
  if (!latest) return task;
  const { stepsDone: _steps, tag: _tag, ...rest } = task;
  // The revision may have fewer steps: never more ticked than there are, and 0 is left out.
  const stepsDone = Math.min(latest.stepsDone ?? 0, task.steps.length);
  return {
    ...rest,
    status: latest.status,
    ...(latest.tag ? { tag: latest.tag } : {}),
    ...(stepsDone ? { stepsDone } : {}),
  };
}

/** A milestone's done date: kept (from latest, else the draft) only while all its tasks are done. */
function withDoneDate(milestone: Milestone, latest: Milestone | undefined): Milestone {
  const { doneAt: _old, ...open } = milestone;
  const allDone = milestone.tasks.length > 0 && milestone.tasks.every((task) => task.status === "done");
  const doneAt = latest?.doneAt ?? milestone.doneAt;
  return allDone && doneAt ? { ...open, doneAt } : open;
}

/**
 * Tasks to add to the draft: in `latest` but not in the draft, and either new since `base`
 * (added elsewhere) or finished (finished work is never dropped). Each comes with the id of
 * the milestone it sits in, in `latest`.
 */
function tasksToBringIn(draft: Plan, base: Plan, latest: Plan): { task: Task; milestoneId: string }[] {
  const inDraft = tasksById(draft);
  const inBase = tasksById(base);
  return latest.milestones.flatMap((milestone) =>
    milestone.tasks
      .filter((task) => !inDraft.has(task.id) && (!inBase.has(task.id) || task.status === "done"))
      .map((task) => ({ task, milestoneId: milestone.id })),
  );
}

/**
 * Merges edits made to the saved plan into an unsaved draft (see the file header).
 *
 * @param draft The draft shown on the Plan screen.
 * @param base The saved plan the draft started from.
 * @param latest The saved plan now.
 * @returns The draft, with the progress, new tasks, notes, learned and backlog of `latest`.
 *   A task brought in goes to the draft milestone with the same id, or else the last one.
 */
export function rebaseDraft(draft: Plan, base: Plan, latest: Plan): Plan {
  const latestTasks = tasksById(latest);
  const latestMilestones = new Map(latest.milestones.map((milestone) => [milestone.id, milestone]));
  const extra = tasksToBringIn(draft, base, latest);
  const lastIndex = draft.milestones.length - 1;
  const homeOf = (milestoneId: string) => {
    const index = draft.milestones.findIndex((milestone) => milestone.id === milestoneId);
    return index === -1 ? lastIndex : index;
  };
  const milestones = draft.milestones.map((milestone, index) => {
    const tasks = milestone.tasks.map((task) => withLatestProgress(task, latestTasks.get(task.id)));
    const added = extra.filter((item) => homeOf(item.milestoneId) === index).map((item) => item.task);
    return withDoneDate({ ...milestone, tasks: [...tasks, ...added] }, latestMilestones.get(milestone.id));
  });
  return { ...draft, milestones, notes: latest.notes, learned: latest.learned, backlog: latest.backlog };
}
