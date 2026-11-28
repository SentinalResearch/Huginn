/**
 * `project_space` module: turns a model's `PlanDraft` into a full `Plan`, keeping what the
 * person already has.
 *
 * Used by the Plan screen after every planner reply. On the first reply there is no plan yet;
 * on later replies ("make streaks optional") the model sends back a whole new draft, and this
 * file matches it against the current plan so that ids, task statuses, notes and what was
 * learned survive the revision. Milestones match by name and tasks by title (ignoring case and
 * spaces), because those are what the model keeps when it changes only part of a plan.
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

/** A task from the draft, keeping the id, status and tag of a task with the same title. */
function mergeTask(draft: DraftTask, old: Task | undefined, newId: () => string): Task {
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
  };
}

/**
 * A milestone with no tasks gets one task with its own name, so the Project page always has a
 * ticket to work on. Small models sometimes leave tasks out.
 */
function tasksOf(draft: DraftMilestone): DraftTask[] {
  if (draft.tasks.length) return draft.tasks;
  return [{ title: draft.name, what: draft.learn, doneWhen: [], steps: [], learn: draft.marks, files: draft.files }];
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
 * Builds the plan from a draft, keeping ids, statuses, notes and history from `previous`.
 *
 * @param previous The current plan, or null for the first draft.
 * @param draft What the model just wrote, from `parsePlanReply`.
 * @param context The idea, project folder name and time.
 * @returns A new plan; `previous` is not changed.
 */
export function mergeDraft(previous: Plan | null, draft: PlanDraft, context: MergeContext): Plan {
  const base = previous ?? emptyPlan(context.idea, context.now);
  const oldMilestones = new Map(base.milestones.map((m) => [key(m.name), m]));
  const oldTasks = new Map(base.milestones.flatMap((m) => m.tasks).map((t) => [key(t.title), t]));
  const newMilestoneId = idMaker("M", base.milestones.map((m) => m.id));
  const newTaskId = idMaker("T", [...oldTasks.values()].map((t) => t.id));

  const milestones = draft.milestones.map((d): Milestone => {
    const old = oldMilestones.get(key(d.name));
    const tasks = tasksOf(d).map((t) => mergeTask(t, oldTasks.get(key(t.title)), newTaskId));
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
