/**
 * `mentor_chat` module: what the Mentor panel's calm feed holds, and how events enter it.
 *
 * The feed (mockup `#mentor .mb`) is one list in time order: events (a test run finished, a
 * milestone was done), the person's questions, the mentor's answers, hint ladders and
 * "Another way" ideas. Keeping them in one list keeps the order true without sorting.
 *
 * Pure functions only; tested in feed.test.ts. useMentorFeed.ts keeps the list in React state.
 */
import type { TestRun } from "../checks";
import type { Plan } from "../project_space";
import { milestoneProgress } from "../project_space";
import type { Idea } from "./ideas";

/** Fields every feed item has. */
interface ItemBase {
  /** Unique within the feed, for React keys and updates. */
  id: string;
  /** When it happened, as Date.now(). */
  at: number;
}

/** "pytest · 4 passed, 1 failed". */
export interface TestsItem extends ItemBase {
  kind: "tests";
  passed: number;
  failed: number;
}

/** "Milestone 1 done · Add and list habits", with its tasks as ticks. */
export interface MilestoneItem extends ItemBase {
  kind: "milestone";
  /** 1-based, as people count. */
  number: number;
  name: string;
  tasks: string[];
}

/** A question the person asked, with the file and line it was asked from ("habits.py:16"). */
export interface YouItem extends ItemBase {
  kind: "you";
  text: string;
  /** "habits.py:16", "habits.py", or "" when no file was open. */
  ref: string;
}

/** A finished mentor answer. */
export interface MentorItem extends ItemBase {
  kind: "mentor";
  text: string;
  /** Thinking, if the model sent any; shown as one quiet folded line, never inline. */
  reasoning: string;
  /** A short quiet line such as "stopped" or an error, or "". */
  note: string;
}

/** A hint ladder: hints arrive all at once and are revealed one at a time. */
export interface HintItem extends ItemBase {
  kind: "hint";
  /** "loading" while the model writes, "ready", or "failed" (see `error`). */
  status: "loading" | "ready" | "failed";
  hints: string[];
  /** How many hints are showing (1 when ready). */
  shown: number;
  error: string;
}

/** An "Another way" idea for lines the person just saved. */
export interface IdeaItem extends ItemBase {
  kind: "idea";
  idea: Idea;
  /** Set when Apply found the lines changed since the save: the card then says so and offers no Apply. */
  stale?: boolean;
}

export type FeedItem = TestsItem | MilestoneItem | YouItem | MentorItem | HintItem | IdeaItem;

/** A short unique id for a feed item. */
export function newItemId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** One minute and one hour in milliseconds, for relativeTime. */
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * How long ago `at` was, in the feed's quiet words: "just now", "2 min", "3 h", or a date.
 * Inputs: both times as Date.now() values. No side effects.
 */
export function relativeTime(at: number, now: number): string {
  const ago = Math.max(0, now - at);
  if (ago < MINUTE_MS) return "just now";
  if (ago < HOUR_MS) return `${Math.floor(ago / MINUTE_MS)} min`;
  if (ago < 24 * HOUR_MS) return `${Math.floor(ago / HOUR_MS)} h`;
  return new Date(at).toLocaleDateString();
}

/** The feed event for a finished test run. */
export function testsItem(run: TestRun): TestsItem {
  return { id: newItemId(), at: run.ranAt, kind: "tests", passed: run.passed, failed: run.failed };
}

/** True when a milestone counts as finished (marked done, or every task done). */
function isDone(plan: Plan, index: number): boolean {
  return milestoneProgress(plan.milestones[index]) >= 1;
}

/**
 * The "Milestone N done" events for milestones that became finished between two versions of
 * the plan. Returns [] when there was no plan before: a plan that was just opened has not
 * "finished" anything, and announcing every old milestone would flood the feed.
 * Milestones are matched by id, so reordering the plan does not create false events.
 */
export function finishedMilestones(before: Plan | null, after: Plan | null, now: number): MilestoneItem[] {
  if (!before || !after) return [];
  const items: MilestoneItem[] = [];
  after.milestones.forEach((milestone, index) => {
    const oldIndex = before.milestones.findIndex((m) => m.id === milestone.id);
    const wasDone = oldIndex !== -1 && isDone(before, oldIndex);
    if (wasDone || !isDone(after, index)) return;
    items.push({
      id: newItemId(),
      at: now,
      kind: "milestone",
      number: index + 1,
      name: milestone.name,
      tasks: milestone.tasks.map((t) => t.title),
    });
  });
  return items;
}
