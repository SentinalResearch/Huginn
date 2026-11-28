/**
 * Project screen: the words the page writes from the plan and the checks, as pure functions.
 *
 * The mockup's sentences ("Halfway through the second milestone.", "2 of 5 · …") are written
 * here from the real plan with simple rules, so a reader can see exactly why the page says what
 * it says. Used by the Project screen's components; tested in projectText.test.ts.
 */
import type { TestRun } from "../../modules/checks";
import { Milestone, Plan, Task, currentMilestoneIndex, milestoneProgress, nextTask } from "../../modules/project_space";
import { testsForTask } from "./taskTests";

/** Ordinal words for the first ten milestones; later ones say "milestone 11". */
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

/** Below this share of finished tasks a milestone is "early"; below the next one, "halfway". */
const EARLY_SHARE = 1 / 3;
const HALFWAY_SHARE = 2 / 3;

/** A date as the mockup writes it: "Nov 26". Empty for a missing or broken date. */
export function shortDay(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "1 task", "3 tasks": a count with its noun, plural when it is not one. */
export function count(n: number, noun: string, plural = `${noun}s`): string {
  return `${n} ${n === 1 ? noun : plural}`;
}

/** True when every milestone is finished (and there is at least one). */
export function allMilestonesDone(plan: Plan): boolean {
  return plan.milestones.length > 0 && plan.milestones.every((m) => milestoneProgress(m) === 1);
}

/** The overline: "<project> · Milestone 2 of 4". */
export function overline(projectName: string, plan: Plan): string {
  if (plan.milestones.length === 0) return projectName;
  return `${projectName} · Milestone ${currentMilestoneIndex(plan) + 1} of ${plan.milestones.length}`;
}

/** The big serif sentence: where the person is in the current milestone. */
export function headline(plan: Plan): string {
  if (plan.milestones.length === 0) return "The plan has no milestones yet.";
  if (allMilestonesDone(plan)) return "Every milestone is done.";
  const index = currentMilestoneIndex(plan);
  const which = ORDINALS[index] ? `the ${ORDINALS[index]} milestone` : `milestone ${index + 1}`;
  const share = milestoneProgress(plan.milestones[index]);
  if (share === 0) return `Starting ${which}.`;
  if (share < EARLY_SHARE) return `Into ${which}.`;
  if (share < HALFWAY_SHARE) return `Halfway through ${which}.`;
  return `Nearly done with ${which}.`;
}

/** The first letter in lower case, so a task title reads inside a sentence ("Next is save a…"). */
function inSentence(title: string): string {
  return title.charAt(0).toLowerCase() + title.slice(1);
}

/** The lead under the headline: what comes next, and a failing test if there is one. */
export function lead(plan: Plan, tests: TestRun | null): string {
  if (allMilestonesDone(plan)) return "Everything in the plan is finished. The wrap-up page is ready when you are.";
  const next = nextTask(plan);
  const failing = tests?.failed ?? 0;
  const first = next ? `Next is ${inSentence(next.title).replace(/[.]$/, "")}.` : "This milestone has no open tasks. Add one below.";
  return failing > 0 ? `${first} ${count(failing, "test")} ${failing === 1 ? "fails" : "fail"} first.` : first;
}

/** The small line under a milestone on the road: "Done · Nov 26", "2 of 5 · dates", "3 tasks · new: …". */
export function roadLine(milestone: Milestone, isCurrent: boolean): string {
  if (milestoneProgress(milestone) === 1) {
    const day = shortDay(milestone.doneAt);
    return day ? `Done · ${day}` : "Done";
  }
  const total = milestone.tasks.length;
  if (isCurrent) {
    const done = milestone.tasks.filter((t) => t.status === "done").length;
    return milestone.learn ? `${done} of ${total} · ${milestone.learn}` : `${done} of ${total}`;
  }
  const tasks = count(total, "task");
  return milestone.learn ? `${tasks} · new: ${milestone.learn}` : tasks;
}

/** One line in "Where the project stands". */
export interface StandItem {
  title: string;
  /** "M1", "M2"… or "tests" for the test line. */
  where: string;
  /** "w" in progress, "e" a test fails, "" otherwise (the mockup's classes). */
  tone: "w" | "e" | "";
  /** The small pill text: "in progress", "test fails", or "". */
  label: string;
}

/** The two columns and the bar of "Where the project stands". */
export interface Standing {
  done: number;
  working: number;
  missing: number;
  works: StandItem[];
  stillMissing: StandItem[];
}

/** True for a task the person has started but not finished. */
function isWorking(task: Task): boolean {
  return task.status === "doing" || task.status === "review";
}

/** The "Still missing" line for an open task, tagged from its status and its tests. */
function missingItem(task: Task, where: string, tests: TestRun | null): StandItem {
  const failing = testsForTask(task, tests).some((test) => !test.passed);
  if (failing) return { title: task.title, where, tone: "e", label: "test fails" };
  if (isWorking(task)) return { title: task.title, where, tone: "w", label: "in progress" };
  return { title: task.title, where, tone: "", label: "" };
}

/**
 * Splits every task into "Works now" (done) and "Still missing" (not done), with counts for the
 * bar. When tests passed, "Works now" ends with "N tests pass", as in the mockup.
 */
export function standing(plan: Plan, tests: TestRun | null): Standing {
  const result: Standing = { done: 0, working: 0, missing: 0, works: [], stillMissing: [] };
  plan.milestones.forEach((milestone, index) => {
    const where = `M${index + 1}`;
    for (const task of milestone.tasks) {
      if (task.status === "done") {
        result.done += 1;
        result.works.push({ title: task.title, where, tone: "", label: "" });
        continue;
      }
      if (isWorking(task)) result.working += 1;
      else result.missing += 1;
      result.stillMissing.push(missingItem(task, where, tests));
    }
  });
  if (tests && tests.passed > 0) result.works.push({ title: `${count(tests.passed, "test")} ${tests.passed === 1 ? "passes" : "pass"}`, where: "tests", tone: "", label: "" });
  return result;
}

/** One concept chip in "Learned so far"; `isNew` draws it highlighted. */
export interface LearnedChip {
  concept: string;
  isNew: boolean;
}

/**
 * "Learned so far": the plan's learned list, plus what finished tasks taught. A concept is "new"
 * when a task of the current milestone teaches it, so this milestone's learning stands out.
 */
export function learnedChips(plan: Plan): LearnedChip[] {
  const concepts: string[] = [...plan.learned];
  for (const milestone of plan.milestones) {
    for (const task of milestone.tasks) {
      if (task.status !== "done") continue;
      for (const concept of task.learn) if (!concepts.includes(concept)) concepts.push(concept);
    }
  }
  const current = plan.milestones[currentMilestoneIndex(plan)];
  const thisMilestone = new Set(current?.tasks.flatMap((t) => t.learn) ?? []);
  return concepts.map((concept) => ({ concept, isNew: thisMilestone.has(concept) }));
}

/** One line of Activity: what happened and when. */
export interface ActivityItem {
  text: string;
  when: string;
}

/**
 * Activity from the plan: finished milestones, newest first. (Recent commits would be better;
 * the git module has no commit log yet.) `today` decides "today" and "yesterday".
 */
export function planActivity(plan: Plan, today: Date): ActivityItem[] {
  const finished = plan.milestones
    .map((milestone, index) => ({ milestone, index }))
    .filter(({ milestone }) => milestone.doneAt && shortDay(milestone.doneAt))
    .sort((a, b) => (b.milestone.doneAt ?? "").localeCompare(a.milestone.doneAt ?? ""));
  return finished.map(({ milestone, index }) => ({ text: `Milestone ${index + 1} done`, when: relativeDay(milestone.doneAt ?? "", today) }));
}

/** "today", "yesterday", or "Nov 26". */
export function relativeDay(iso: string, today: Date): string {
  const day = new Date(iso);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const daysAgo = Math.round((startOf(today) - startOf(day)) / 86_400_000);
  if (daysAgo === 0) return "today";
  if (daysAgo === 1) return "yesterday";
  return shortDay(iso);
}
