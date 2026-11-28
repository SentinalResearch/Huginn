/**
 * `project_space` module: turns a model's `PlanDraft` into a full `Plan`, keeping what the
 * person already has.
 *
 * Used by the Plan screen after every planner reply. On the first reply there is no plan yet;
 * on later replies ("make streaks optional") the model sends back a whole new draft, and this
 * file matches it against the current plan so that ids, task statuses, ticked steps, notes and
 * what was learned survive the revision. The current plan is sent with its ids (planDraft.ts,
 * `planToDraftJson`), so milestones and tasks match by id first; when the model left an id out,
 * they match by name or title (ignoring case and spaces). An id the old plan never had is
 * ignored, so a model cannot claim another task's id by inventing one.
 *
 * Finished work stays finished (the Plan screen promises it): a done task the model left out
 * is put back, in its old milestone if that is still there, or else in the first one.
 *
 * Pure functions only; tested in planMerge.test.ts.
 */
import { layoutLines } from "./layoutTree";
import { Milestone, Plan, Task, emptyPlan } from "./plan";
import type { DraftMilestone, DraftTask, PlanDraft } from "./planDraft";

/** What the merge needs besides the draft. */
export interface MergeContext {
  /** The person's first message, kept as the plan's idea when there is no plan yet. */
  idea: string;
  /** The project folder's name, the first line of the layout tree. */
  rootName: string;
  /** Used for `createdAt` of a new plan. */
  now: Date;
}

/** A name for matching: lower case, single spaces. */
function key(name: string): string {
  return name.toLowerCase().replace(/\s+/g, " ").trim();
}

/** The highest number used in ids like "T-7" or "M-2" with this prefix. */
function highestId(ids: string[], prefix: string): number {
  return ids.reduce((max, id) => {
    const match = new RegExp(`^${prefix}-(\\d+)$`).exec(id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
}

/** Hands out the next id for a prefix, after the ones already used. */
function idMaker(prefix: string, used: string[]): () => string {
  let next = highestId(used, prefix);
  return () => `${prefix}-${++next}`;
}

/**
 * Finds the old task or milestone a draft item stands for: the same id, else the same name.
 * `used` holds ids already matched, so two draft items never take over the same old one (the
 * second one becomes new). Side effect: adds the match's id to `used`.
 */
function claimOld<T extends { id: string }>(id: string, name: string, byId: Map<string, T>, byName: Map<string, T>, used: Set<string>): T | undefined {
  const candidates = [byId.get(id), byName.get(key(name))];
  const found = candidates.find((item): item is T => item !== undefined && !used.has(item.id));
  if (found) used.add(found.id);
  return found;
}

/** A task from the draft, keeping the id, status, ticked steps and tag of the old task it stands for. */
function mergeTask(draft: DraftTask, old: Task | undefined, newId: () => string): Task {
  // Ticked steps stay ticked; a revision that shortened the steps can't leave more ticked than exist.
  const stepsDone = old?.stepsDone ? Math.min(old.stepsDone, draft.steps.length) : 0;
  return {
    id: old?.id ?? newId(),
    title: draft.title,
    what: draft.what,
    doneWhen: draft.doneWhen,
    steps: draft.steps,
    files: draft.files,
    learn: draft.learn,
    status: old?.status ?? "todo",
    ...(old?.tag ? { tag: old.tag } : {}),
    ...(stepsDone ? { stepsDone } : {}),
  };
}

/**
 * Puts back finished tasks the draft left out: each one goes to the new milestone that has its
 * old milestone's id, or to the first milestone when that one is gone. Finished tasks go first,
 * in their old order, because they were done first.
 */
function keepFinishedTasks(milestones: Milestone[], previous: Milestone[], used: Set<string>): Milestone[] {
  if (milestones.length === 0) return milestones;
  const extra = new Map<number, Task[]>();
  for (const oldMilestone of previous) {
    const dropped = oldMilestone.tasks.filter((t) => t.status === "done" && !used.has(t.id));
    if (dropped.length === 0) continue;
    const home = Math.max(0, milestones.findIndex((m) => m.id === oldMilestone.id));
    extra.set(home, [...(extra.get(home) ?? []), ...dropped]);
  }
  return milestones.map((m, i) => (extra.has(i) ? { ...m, tasks: [...extra.get(i)!, ...m.tasks] } : m));
}

/**
 * A milestone with no tasks gets one task with its own name, so the Project page always has a
 * ticket to work on. Small models sometimes leave tasks out.
 */
function tasksOf(draft: DraftMilestone): DraftTask[] {
  if (draft.tasks.length) return draft.tasks;
  return [{ id: "", title: draft.name, what: draft.learn, doneWhen: [], steps: [], learn: draft.marks, files: draft.files }];
}

/** When nothing has been started, the first task of the first milestone becomes "doing". */
function markFirstTaskDoing(milestones: Milestone[]): Milestone[] {
  const started = milestones.some((m) => m.tasks.some((t) => t.status !== "todo"));
  const first = milestones[0];
  if (started || !first || first.tasks.length === 0) return milestones;
  const tasks = first.tasks.map((t, i) => (i === 0 ? { ...t, status: "doing" as const } : t));
  return [{ ...first, tasks }, ...milestones.slice(1)];
}

/**
 * Builds the plan from a draft, keeping ids, statuses, ticked steps, finished tasks, notes and
 * history from `previous`.
 *
 * @param previous The current plan, or null for the first draft.
 * @param draft What the model just wrote, from `parsePlanReply`.
 * @param context The idea, project folder name and time.
 * @returns A new plan; `previous` is not changed.
 */
export function mergeDraft(previous: Plan | null, draft: PlanDraft, context: MergeContext): Plan {
  const base = previous ?? emptyPlan(context.idea, context.now);
  const allOldTasks = base.milestones.flatMap((m) => m.tasks);
  const milestonesById = new Map(base.milestones.map((m) => [m.id, m]));
  const milestonesByName = new Map(base.milestones.map((m) => [key(m.name), m]));
  const tasksById = new Map(allOldTasks.map((t) => [t.id, t]));
  const tasksByTitle = new Map(allOldTasks.map((t) => [key(t.title), t]));
  const newMilestoneId = idMaker("M", base.milestones.map((m) => m.id));
  const newTaskId = idMaker("T", allOldTasks.map((t) => t.id));
  const usedMilestones = new Set<string>();
  const usedTasks = new Set<string>();

  const drawn = draft.milestones.map((d): Milestone => {
    const old = claimOld(d.id, d.name, milestonesById, milestonesByName, usedMilestones);
    const tasks = tasksOf(d).map((t) => mergeTask(t, claimOld(t.id, t.title, tasksById, tasksByTitle, usedTasks), newTaskId));
    const files = d.files.length ? d.files : [...new Set(tasks.flatMap((t) => t.files))];
    return {
      id: old?.id ?? newMilestoneId(),
      name: d.name,
      learn: d.learn,
      learnMarks: d.marks,
      files,
      tasks,
      ...(old?.doneAt ? { doneAt: old.doneAt } : {}),
    };
  });
  const milestones = keepFinishedTasks(drawn, base.milestones, usedTasks);

  return {
    ...base,
    idea: base.idea || context.idea,
    title: draft.title || base.title,
    milestones: markFirstTaskDoing(milestones),
    layout: layoutLines(context.rootName, draft.layout),
    layoutFiles: draft.layout,
    sessions: draft.sessions ?? base.sessions,
    suggestions: draft.suggestions,
  };
}
