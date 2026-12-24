/**
 * `project_space` module: turns a model's `PlanDraft` into a full `Plan`, keeping what the
 * person already has.
 *
 * Used by the Plan screen after every planner reply. On the first reply there is no plan yet;
 * on later replies ("make streaks optional") the model sends back only what changes, and this
 * file matches it against the current plan so that ids, task statuses, ticked steps, notes and
 * what was learned survive the revision. The current plan is sent with its ids (planDraft.ts,
 * `planForRevision`), so milestones and tasks match by id first; when the model left an id out,
 * they match by name or title (ignoring case and spaces). An id the old plan never had is
 * ignored, so a model cannot claim another task's id by inventing one.
 *
 * What a revision leaves out stays: milestones, tasks, and empty fields of the ones it does send.
 * Only what the model lists in `remove` goes. It used to be the other way round (the draft was
 * the whole new plan), and small models asked to rename one milestone sent just that one, which
 * wiped the rest (3 of 3 tries, Qwen2.5 3B and Gemma 3 4B). There is no "start over" flag on
 * purpose: in testing, a small model set one when asked for a rename.
 *
 * Finished work stays finished (the Plan screen promises it): a done task is never removed. If its
 * milestone goes, it moves to the first one.
 *
 * Pure functions only; tested in planMerge.test.ts.
 */
import { layoutLines } from "./layoutTree";
import { Milestone, Plan, Task, emptyPlan } from "./plan";
import type { DraftMilestone, DraftTask, PlanDraft } from "./planDraft";
import { withOmitted } from "./planOrder";
import { plannedFiles } from "./starterFiles";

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

/**
 * True when a new milestone was given an existing milestone's id by mistake: another name, and
 * only tasks the plan never had. Small models do this ("Email reminders" came back as M-5, the
 * weekly report). Read as a new milestone, nothing is lost; read as a change, M-5's name would be.
 */
function borrowsId(draft: DraftMilestone, old: Milestone | undefined, tasksById: Map<string, Task>, tasksByTitle: Map<string, Task>): boolean {
  if (!old || !draft.name || key(draft.name) === key(old.name)) return false;
  return draft.tasks.length > 0 && draft.tasks.every((t) => !tasksById.has(t.id) && !tasksByTitle.has(key(t.title)));
}

/** The draft's list, or the old one when the draft left it empty. */
function listOr(drawn: string[], old: string[] | undefined): string[] {
  return drawn.length ? drawn : (old ?? []);
}

/**
 * A task from the draft, keeping the id, status, ticked steps and tag of the old task it stands
 * for, and the old text of every field the draft left empty.
 */
function mergeTask(draft: DraftTask, old: Task | undefined, newId: () => string): Task {
  const steps = listOr(draft.steps, old?.steps);
  // Ticked steps stay ticked; a revision that shortened the steps can't leave more ticked than exist.
  const stepsDone = old?.stepsDone ? Math.min(old.stepsDone, steps.length) : 0;
  return {
    id: old?.id ?? newId(),
    title: draft.title || (old?.title ?? ""),
    what: draft.what || (old?.what ?? ""),
    doneWhen: listOr(draft.doneWhen, old?.doneWhen),
    steps,
    files: listOr(draft.files, old?.files),
    learn: listOr(draft.learn, old?.learn),
    status: old?.status ?? "todo",
    ...(old?.tag ? { tag: old.tag } : {}),
    ...(stepsDone ? { stepsDone } : {}),
  };
}

/** A milestone from the draft with its merged tasks, keeping what the draft left empty from the old one. */
function mergeMilestone(draft: DraftMilestone, old: Milestone | undefined, tasks: Task[], newId: () => string): Milestone {
  const files = listOr(draft.files, old?.files);
  return {
    id: old?.id ?? newId(),
    name: draft.name || (old?.name ?? ""),
    learn: draft.learn || (old?.learn ?? ""),
    learnMarks: draft.learn ? draft.marks : (old?.learnMarks ?? []),
    files: files.length ? files : [...new Set(tasks.flatMap((t) => t.files))],
    tasks,
    ...(old?.doneAt ? { doneAt: old.doneAt } : {}),
  };
}

/**
 * Puts back the milestones and tasks a revision left out, except what it asked to remove.
 *
 * @param drawn The milestones the model sent, merged.
 * @param previous The milestones before the revision.
 * @param remove Ids and names from the draft, as `key` writes them.
 */
function keepOmitted(drawn: Milestone[], previous: Milestone[], remove: Set<string>): Milestone[] {
  const inDraft = new Set(drawn.flatMap((m) => [m.id, ...m.tasks.map((t) => t.id)]));
  // Something the model both sent and listed in `remove` stays: it is not "omitted".
  const stays = (id: string, name: string) => !inDraft.has(id) && !remove.has(key(id)) && !remove.has(key(name));
  const omittedTasks = (old: Milestone) => old.tasks.filter((t) => stays(t.id, t.title));

  const filled = drawn.map((m) => {
    const old = previous.find((p) => p.id === m.id);
    return old ? { ...m, tasks: withOmitted(m.tasks, old.tasks, omittedTasks(old)) } : m;
  });
  const omitted = previous
    .filter((m) => stays(m.id, m.name))
    .map((m) => ({ ...m, tasks: omittedTasks(m) }))
    // A milestone whose tasks were all moved elsewhere or removed has nothing left to do.
    .filter((m) => m.tasks.length > 0);
  return withOmitted(filled, previous, omitted);
}

/**
 * Puts back finished tasks that are gone from the plan: each one goes to the milestone that has
 * its old milestone's id, or to the first milestone when that one is gone. Finished tasks go
 * first, in their old order, because they were done first.
 */
function keepFinishedTasks(milestones: Milestone[], previous: Milestone[]): Milestone[] {
  if (milestones.length === 0) return milestones;
  const present = new Set(milestones.flatMap((m) => m.tasks.map((t) => t.id)));
  const extra = new Map<number, Task[]>();
  for (const oldMilestone of previous) {
    const dropped = oldMilestone.tasks.filter((t) => t.status === "done" && !present.has(t.id));
    if (dropped.length === 0) continue;
    const home = Math.max(0, milestones.findIndex((m) => m.id === oldMilestone.id));
    extra.set(home, [...(extra.get(home) ?? []), ...dropped]);
  }
  return milestones.map((m, i) => (extra.has(i) ? { ...m, tasks: [...extra.get(i)!, ...m.tasks] } : m));
}

/**
 * A new milestone with no tasks gets one task with its own name, so the Project page always has
 * a ticket to work on. Small models sometimes leave tasks out. An old milestone sent without
 * tasks just keeps the ones it has.
 */
function tasksOf(draft: DraftMilestone, isNew: boolean, tasksById: Map<string, Task>): DraftTask[] {
  // A task without a title that is not in the plan is a slip of the model's: nothing to show.
  const usable = draft.tasks.filter((t) => t.title || tasksById.has(t.id));
  if (usable.length || !isNew) return usable;
  return [{ id: "", title: draft.name, what: draft.learn, doneWhen: [], steps: [], learn: draft.marks, files: draft.files }];
}

/** The id in "M-5 Print a report": models sometimes copy the whole line of the plan. "M-5" alone stays. */
const LEADING_ID = /^[MT]-\d+[\s:.]+(?=\S)/i;

/**
 * What a revision removes, as `key` writes ids and names, or nothing when it can't be believed:
 * dropping more than half of the milestones while adding none is a confused model, not a wish.
 * (Asked for a rename, a small model once listed every milestone here.) For a different project
 * the model sends new milestones too, and then the old ones may all go.
 */
function believedRemovals(draft: PlanDraft, drawn: Milestone[], previous: Milestone[]): Set<string> {
  const remove = new Set(draft.remove.map((entry) => key(entry.replace(LEADING_ID, ""))));
  const dropped = previous.filter((m) => remove.has(key(m.id)) || remove.has(key(m.name))).length;
  const addsNew = drawn.some((m) => !previous.some((p) => p.id === m.id));
  return dropped * 2 > previous.length && !addsNew ? new Set() : remove;
}

/** The plan's files after a revision: the old ones and any new ones, without the removed ones. */
function mergeLayout(previous: Plan | null, draft: PlanDraft, remove: Set<string>): string[] {
  if (!previous) return draft.layout;
  const old = previous.layoutFiles ?? plannedFiles(previous);
  return [...new Set([...old, ...draft.layout])].filter((path) => !remove.has(key(path)));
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
 * @param draft What the model just wrote, from `parsePlanReply`: a whole plan the first time,
 *   only the changes after that.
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

  const drawn = draft.milestones.flatMap((d): Milestone[] => {
    const id = borrowsId(d, milestonesById.get(d.id), tasksById, tasksByTitle) ? "" : d.id;
    const old = claimOld(id, d.name, milestonesById, milestonesByName, usedMilestones);
    // An item with an unknown id and no name is a slip of the model's: there is nothing to show.
    if (!old && !d.name) return [];
    const tasks = tasksOf(d, !old, tasksById).flatMap((t) => {
      const oldTask = claimOld(t.id, t.title, tasksById, tasksByTitle, usedTasks);
      // Without a title only an old task counts, and the draft may have named it twice.
      return oldTask || t.title ? [mergeTask(t, oldTask, newTaskId)] : [];
    });
    return [mergeMilestone(d, old, tasks, newMilestoneId)];
  });
  const remove = believedRemovals(draft, drawn, base.milestones);
  const kept = keepOmitted(drawn, base.milestones, remove);
  // Nothing left (its tasks were all removed one by one): keep the old plan, not an empty one.
  const milestones = kept.length ? keepFinishedTasks(kept, base.milestones) : base.milestones;
  const layout = mergeLayout(previous, draft, remove);

  return {
    ...base,
    idea: base.idea || context.idea,
    title: draft.title || base.title,
    milestones: markFirstTaskDoing(milestones),
    layout: layoutLines(context.rootName, layout),
    layoutFiles: layout,
    sessions: draft.sessions ?? base.sessions,
    suggestions: draft.suggestions,
  };
}
