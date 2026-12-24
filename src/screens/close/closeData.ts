/**
 * Close screen: what the wrap-up page says, worked out from the plan, the checks and git, as
 * pure functions (CloseScreen and its parts draw it; tested in closeData.test.ts).
 *
 * Only numbers we can measure honestly are shown. The mockup also counts sessions, commits and
 * hints used; the app does not record those yet, so they are left out rather than guessed.
 */
import type { Problem, TestRun } from "../../modules/checks";
import { Plan, milestoneProgress } from "../../modules/project_space";

/** Number words for small counts ("All four milestones"); larger ones use digits. */
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** How many concepts the "What you learned" bars and the lead name at most. */
const MAX_SKILLS = 6;
const MAX_LEAD_CONCEPTS = 3;

/** "1 task", "3 tasks". */
export function count(n: number, noun: string): string {
  return `${n} ${n === 1 ? noun : `${noun}s`}`;
}

/** A date as "Nov 12". Empty for a missing or broken date. */
export function shortDay(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** The large-model review's state, as the final checks show it. */
export type ReviewState = "asking" | "passed" | "needs work" | "no model" | "failed" | "waiting" | "ask first";

/** What the final checks are worked out from. */
export interface CheckInputs {
  plan: Plan;
  tests: TestRun | null;
  testsRunning: boolean;
  problems: Problem[];
  /** Set when Ruff could not run (then "no problems" cannot be claimed). */
  problemsNote?: string;
  /** Files not committed, or null while unknown. */
  uncommitted: number | null;
  branch: string | null;
  review: ReviewState;
}

/** One line of "Final checks". */
export interface CheckLine {
  label: string;
  detail: string;
  ok: boolean;
}

/** The milestones line: "All four milestones · 3 / 4". */
function milestonesCheck(plan: Plan): CheckLine {
  const total = plan.milestones.length;
  const done = plan.milestones.filter((m) => milestoneProgress(m) === 1).length;
  const label = total === 1 ? "The milestone" : total === 2 ? "Both milestones" : `All ${NUMBER_WORDS[total] ?? total} milestones`;
  return { label, detail: `${done} / ${total}`, ok: total > 0 && done === total };
}

/** The tests line: passes only after a run with tests and no failures. */
function testsCheck(tests: TestRun | null, running: boolean): CheckLine {
  if (running) return { label: "Tests pass", detail: "running…", ok: false };
  if (!tests || tests.passed + tests.failed === 0) return { label: "Tests pass", detail: "none run", ok: false };
  if (tests.failed > 0) return { label: "Tests pass", detail: `${tests.failed} failing`, ok: false };
  return { label: "Tests pass", detail: String(tests.passed), ok: true };
}

/** The Ruff line. Hints do not count as problems. */
function ruffCheck(problems: Problem[], note: string | undefined): CheckLine {
  if (note) return { label: "No Ruff problems", detail: "not checked", ok: false };
  const serious = problems.filter((p) => p.severity !== "hint").length;
  return { label: "No Ruff problems", detail: String(serious), ok: serious === 0 };
}

/** The git line: shows the branch when everything is committed. */
function gitCheck(uncommitted: number | null, branch: string | null): CheckLine {
  if (uncommitted === null) return { label: "Everything committed", detail: "…", ok: false };
  if (uncommitted > 0) return { label: "Everything committed", detail: `${uncommitted} not committed`, ok: false };
  return { label: "Everything committed", detail: branch ?? "committed", ok: true };
}

/** The five final checks, in the mockup's order. */
export function finalChecks(inputs: CheckInputs): CheckLine[] {
  return [
    milestonesCheck(inputs.plan),
    testsCheck(inputs.tests, inputs.testsRunning),
    ruffCheck(inputs.problems, inputs.problemsNote),
    gitCheck(inputs.uncommitted, inputs.branch),
    { label: "Large-model review", detail: inputs.review, ok: inputs.review === "passed" },
  ];
}

/** Every finished task's title, in plan order. */
export function builtList(plan: Plan): string[] {
  return plan.milestones.flatMap((m) => m.tasks.filter((t) => t.status === "done").map((t) => t.title));
}

/** One bar of "What you learned": `start` and `now` from 0 to 1. */
export interface Skill {
  concept: string;
  start: number;
  now: number;
}

/**
 * "What you learned", with a simple rule a reader can check:
 *   now   = the share of the plan's tasks teaching the concept that are done
 *           (a concept in plan.learned that no task names counts as fully learned);
 *   start = 0, because the app does not record what the person knew before the project.
 * The concepts with the highest "now" come first.
 */
export function skills(plan: Plan): Skill[] {
  const taught = new Map<string, { done: number; total: number }>();
  for (const task of plan.milestones.flatMap((m) => m.tasks)) {
    for (const concept of task.learn) {
      const entry = taught.get(concept) ?? { done: 0, total: 0 };
      entry.total += 1;
      if (task.status === "done") entry.done += 1;
      taught.set(concept, entry);
    }
  }
  for (const concept of plan.learned) if (!taught.has(concept)) taught.set(concept, { done: 1, total: 1 });
  const list = [...taught].map(([concept, { done, total }]) => ({ concept, start: 0, now: done / total }));
  return list.filter((s) => s.now > 0).sort((a, b) => b.now - a.now).slice(0, MAX_SKILLS);
}

/** The lead: a sentence of what was done, then the concepts to mark ("You now use …"). */
export function leadParts(plan: Plan): { sentence: string; concepts: string[] } {
  const total = plan.milestones.length;
  const done = plan.milestones.filter((m) => milestoneProgress(m) === 1).length;
  const tasks = builtList(plan).length;
  const sentence = done === total ? `${count(total, "milestone")} and ${count(tasks, "task")}.` : `${done} of ${total} milestones done so far.`;
  return { sentence, concepts: skills(plan).slice(0, MAX_LEAD_CONCEPTS).map((s) => s.concept) };
}

/** The latest milestone finish date, or "" when none is finished. */
export function finishedOn(plan: Plan): string {
  const dates = plan.milestones.map((m) => m.doneAt ?? "").filter(Boolean).sort();
  return shortDay(dates.at(-1));
}

/** One number in `.clstats`. */
export interface Stat {
  value: string;
  label: string;
}

/** The numbers row; `pythonLines` is null while the files are being counted; `work` is the logged sessions, if any. */
export function stats(plan: Plan, tests: TestRun | null, pythonLines: number | null, work?: { sessions: number; worked: string } | null): Stat[] {
  const done = plan.milestones.filter((m) => milestoneProgress(m) === 1).length;
  const list: Stat[] = [{ value: pythonLines === null ? "…" : String(pythonLines), label: "lines of Python" }];
  // From the session store: only when sessions were logged (older projects have none).
  if (work && work.sessions > 0) list.push({ value: String(work.sessions), label: `sessions · ${work.worked}` });
  if (tests && tests.passed + tests.failed > 0) list.push({ value: String(tests.passed + tests.failed), label: "tests" });
  list.push({ value: String(builtList(plan).length), label: "tasks done" });
  list.push({ value: `${done} / ${plan.milestones.length}`, label: "milestones" });
  list.push({ value: String(skills(plan).length), label: "concepts" });
  return list;
}

/** Lines that hold something (not blank), the honest "lines written" count. */
export function codeLines(text: string): number {
  return text.split("\n").filter((line) => line.trim() !== "").length;
}
