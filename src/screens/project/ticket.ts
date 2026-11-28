/**
 * Project screen: what a ticket shows for a task, as pure functions (TicketSheet.tsx draws it).
 *
 * The ticket's flow (Open → Planned → Coding → Review → Done) comes from the task's status;
 * its "Done when" lines are ticked from the latest test run (rules in taskTests.ts); its files
 * are tagged from git's changes and the tests; "Connected" lists the tasks just before and
 * after it in the plan. Tested in ticket.test.ts.
 */
import type { TestRun } from "../../modules/checks";
import type { Plan, Task } from "../../modules/project_space";
import { TaskWithSteps, findTask, stepsDoneOf } from "./planEdit";
import { lineState, testsForLine } from "./taskTests";

/** The five stages of the mockup's `.flow`, with their small line. */
export const FLOW_STAGES = [
  { name: "Open", about: "you wrote it" },
  { name: "Planned", about: "mentor mapped files" },
  { name: "Coding", about: "you, with hints" },
  { name: "Review", about: "large model checks" },
  { name: "Done", about: "tests pass, committed" },
] as const;

/** How the status reads in the ticket's pill. */
export const STATUS_LABEL: Record<Task["status"], string> = { todo: "To do", doing: "In progress", review: "In review", done: "Done" };

/**
 * The class of each flow stage: "d" passed, "fc" the current one, "" still ahead.
 * A "todo" task sits at Planned when the mentor gave it steps or files, else at Open.
 */
export function flowClasses(task: Task): ("d" | "fc" | "")[] {
  if (task.status === "done") return FLOW_STAGES.map(() => "d");
  const planned = task.steps.length > 0 || task.files.length > 0;
  const current = { todo: planned ? 1 : 0, doing: 2, review: 3 }[task.status];
  return FLOW_STAGES.map((_, index) => (index < current ? "d" : index === current ? "fc" : ""));
}

/** One "Done when" line with its tick and the small note ("test_x fails"). */
export interface DoneWhenLine {
  text: string;
  state: "ok" | "bad" | "";
  note: string;
}

/** The "Done when" lines, ticked where a test names them. */
export function doneWhenLines(task: Task, run: TestRun | null): DoneWhenLine[] {
  return task.doneWhen.map((text) => {
    const state = lineState(text, run);
    const failing = testsForLine(text, run).filter((t) => !t.passed);
    return { text, state, note: failing.length ? `${failing[0].name} fails` : "" };
  });
}

/** One suggested step: ticked ("ok"), the one to do now ("cur"), or later (""). */
export interface StepLine {
  text: string;
  state: "ok" | "cur" | "";
}

/** The steps, ticked up to the task's saved progress; the first open one is "cur" while the task is open. */
export function stepLines(task: TaskWithSteps): StepLine[] {
  const ticked = task.status === "done" ? task.steps.length : stepsDoneOf(task);
  return task.steps.map((text, index) => ({ text, state: index < ticked ? "ok" : index === ticked ? "cur" : "" }));
}

/** The progress to save when a step is clicked: ticking it ticks the steps before it; clicking a ticked one unticks from there. */
export function stepsAfterClick(task: TaskWithSteps, index: number): number {
  return index < stepsDoneOf(task) ? index : index + 1;
}

/** One file in "Files this touches". */
export interface FileLine {
  path: string;
  /** The first file is the hub: the one the person changes. */
  hub: boolean;
  /** A data file the code reads or writes (`.json`, `.csv`…), not code: drawn quieter (mockup `.nt`). */
  data: boolean;
  about: string;
  /** Right-hand note and its colour: "p" lines added (green), "e" failing (red), "" plain. */
  note: string;
  tone: "p" | "e" | "";
}

/** Lines added per changed file (relative path → count), from the git module's changes. */
export type AddedLines = Record<string, number>;

/** File endings of data a program reads or writes while it runs, rather than code. */
const DATA_FILE = /\.(json|csv|tsv|txt|db|sqlite|sqlite3|yaml|yml|xml|pickle|pkl)$/i;

/** The task's files, with what git and the tests say about each. */
export function fileLines(task: Task, run: TestRun | null, added: AddedLines): FileLine[] {
  return task.files.map((path, index) => {
    const hub = index === 0;
    const data = !hub && DATA_FILE.test(path);
    const failing = run?.tests.filter((t) => t.file === path && !t.passed).length ?? 0;
    const isTest = run?.tests.some((t) => t.file === path) || /(^|\/)test_[^/]*\.py$|_test\.py$/.test(path);
    const about = hub ? "you change this" : isTest ? "checks this ticket" : data ? "data it uses" : "also touched";
    if (failing > 0) return { path, hub, data, about, note: `${failing} ${failing === 1 ? "fails" : "fail"}`, tone: "e" };
    if (added[path]) return { path, hub, data, about, note: `+${added[path]}`, tone: "p" };
    // The mockup marks a data file "runtime": it matters when the program runs, not in the diff.
    return { path, hub, data, about, note: data ? "runtime" : "", tone: "" };
  });
}

/** A neighbouring task in "Connected". */
export interface LinkLine {
  /** "before" or "after", its place in the plan. */
  relation: "before" | "after";
  task: Task;
  /** "M3" when it is in another milestone, else "". */
  where: string;
}

/** The tasks just before and after this one, across milestones, in plan order. */
export function connectedTasks(plan: Plan, taskId: string): LinkLine[] {
  const all = plan.milestones.flatMap((m, index) => m.tasks.map((task) => ({ task, milestoneIndex: index })));
  const at = all.findIndex((entry) => entry.task.id === taskId);
  if (at === -1) return [];
  const own = all[at].milestoneIndex;
  const where = (milestoneIndex: number) => (milestoneIndex === own ? "" : `M${milestoneIndex + 1}`);
  const links: LinkLine[] = [];
  if (at > 0) links.push({ relation: "before", task: all[at - 1].task, where: where(all[at - 1].milestoneIndex) });
  if (at < all.length - 1) links.push({ relation: "after", task: all[at + 1].task, where: where(all[at + 1].milestoneIndex) });
  return links;
}

/**
 * The question "Ask the mentor" puts in the Mentor's box for a task, e.g. "Help me get started
 * on T-3, “Handle a missing file”: …". The person reads and sends it; asking for a nudge, not
 * the code, matches how the Mentor teaches. "" when the task is not in the plan. No side effects.
 */
export function askAboutTask(plan: Plan, taskId: string): string {
  const place = findTask(plan, taskId);
  if (!place) return "";
  const { task } = place;
  const what = task.what ? ` ${task.what}` : "";
  return `Help me get started on ${task.id}, “${task.title}”.${what} What should I think about first?`;
}
