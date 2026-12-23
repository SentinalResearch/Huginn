/**
 * `project_space` module: the shape of a project's plan, and pure helpers to read it.
 *
 * The plan is the spine of a project (design doc: "The plan is the spine"). The Plan screen
 * draws it, the Code screen groups files by milestone, the Project page tracks it, and the Close
 * page reports on it. It is saved in the project folder as `project.plan.json` (for the app) and
 * `PLAN.md` (for people), so it is versioned with the code.
 *
 * Pure functions only; tested in plan.test.ts. Loading and saving are in api.ts.
 */

/**
 * Bumped when the saved shape changes, so old files can be upgraded.
 * 2: `learningMode` (true/false) became `mode` ("build" or "learn"); parsePlan reads both.
 */
export const PLAN_VERSION = 2;

/**
 * How the AI works with the person on this project, chosen when the project is planned:
 * - "build": the 10x-engineer way. Answers come straight from the person's own code (the
 *   method, the docs, working lines), "Another way" can be applied, ghost text gives whole
 *   lines, and a task ticks itself done when its tests pass.
 * - "learn": guided. Hints come one step at a time, the Mentor never writes the finished code
 *   for the task, ghost text only hints, and the person ticks tasks themselves.
 */
export type ProjectMode = "build" | "learn";

/** The mode a new project starts in. */
export const DEFAULT_MODE: ProjectMode = "build";

/** One task, shown as a ticket on the Project page. */
export interface Task {
  /** Short id such as "T-7", shown on the ticket. */
  id: string;
  title: string;
  /** What it does, in a sentence ("When I run checkin read, today's date is saved…"). */
  what: string;
  /** Checks that say it is finished. */
  doneWhen: string[];
  /** Steps the mentor suggests, in order. */
  steps: string[];
  /** Files this task touches, relative to the project folder. */
  files: string[];
  /** Concepts it teaches, e.g. "dict.setdefault". */
  learn: string[];
  status: "todo" | "doing" | "review" | "done";
  /** Set when the mentor (not the person) added it, e.g. "mentor found this". */
  tag?: string;
  /** How many of `steps` the person has ticked so far on the ticket (Project page). */
  stepsDone?: number;
}

/** One milestone: a user-facing outcome with its tasks. */
export interface Milestone {
  id: string;
  name: string;
  /** What it teaches, in a few words ("Dates and dictionaries"). */
  learn: string;
  /** Files it creates or changes, relative to the project folder. */
  files: string[];
  tasks: Task[];
  /** ISO date when it was finished, if it is. */
  doneAt?: string;
  /** Words in `learn` to highlight (drawn with <mark>), e.g. ["lists"]. Optional; added by the Plan screen. */
  learnMarks?: string[];
}

/** The whole plan. */
export interface Plan {
  version: number;
  /** One line, e.g. "A habit tracker for the command line". */
  title: string;
  /** The idea in the person's own words. */
  idea: string;
  milestones: Milestone[];
  /** Planned folder layout, one path per line, e.g. "habit-tracker/", "├ main.py". */
  layout: string[];
  /** Free notes the person or mentor keeps. */
  notes: string;
  /** Concepts learned so far. */
  learned: string[];
  /** Ideas kept for later, so the first version ships. */
  backlog: string[];
  /** Build or Learn (see ProjectMode). */
  mode: ProjectMode;
  /** Starter files: Start coding creates the planned files with a small starting point. */
  starterFiles: boolean;
  createdAt: string;
  /** About how many one-hour sessions the plan takes, as the planner guessed. Optional. */
  sessions?: number;
  /** Short follow-ups the planner proposed ("Make streaks optional"), shown as chips. Optional. */
  suggestions?: string[];
  /**
   * The planned files as plain relative paths ("habits.py", "tests/test_habits.py"). `layout`
   * holds the same list drawn as a tree for people. Optional: plans saved before it lack it.
   */
  layoutFiles?: string[];
}

/**
 * A change to the plan: either the whole new plan, or a function that makes the new plan from
 * the latest one. Use the function form when the change is decided after waiting (for example
 * for a model), so it applies to the plan as it is then, not as it was when the wait began.
 */
export type PlanChange = Plan | ((latest: Plan) => Plan);

/**
 * Applies a `PlanChange` to the latest plan.
 *
 * @param latest The plan as it is now, or null when there is none.
 * @param change A whole plan, or a function of the latest plan.
 * @returns The new plan, or null when `change` is a function and there is no plan to apply it to.
 */
export function applyPlanChange(latest: Plan | null, change: PlanChange): Plan | null {
  if (typeof change !== "function") return change;
  return latest ? change(latest) : null;
}

/**
 * The mode of a saved plan. Plans saved before version 2 have `learningMode` instead: true
 * meant Learn, false meant Build. Anything unreadable gets DEFAULT_MODE.
 */
function modeOf(mode: unknown, learningMode: unknown): ProjectMode {
  if (mode === "build" || mode === "learn") return mode;
  if (typeof learningMode === "boolean") return learningMode ? "learn" : "build";
  return DEFAULT_MODE;
}

/** True for a project in Learn mode, where the AI guides instead of handing over code. */
export function isLearning(plan: Pick<Plan, "mode"> | null | undefined): boolean {
  return plan?.mode === "learn";
}

/** A new, empty plan for an idea. */
export function emptyPlan(idea: string, now: Date): Plan {
  return {
    version: PLAN_VERSION,
    title: "",
    idea,
    milestones: [],
    layout: [],
    notes: "",
    learned: [],
    backlog: [],
    mode: DEFAULT_MODE,
    starterFiles: false,
    createdAt: now.toISOString(),
  };
}

/** How far a milestone is, from 0 to 1, by finished tasks. A milestone with no tasks is 0 (or 1 if marked done). */
export function milestoneProgress(milestone: Milestone): number {
  if (milestone.doneAt) return 1;
  if (milestone.tasks.length === 0) return 0;
  return milestone.tasks.filter((t) => t.status === "done").length / milestone.tasks.length;
}

/** Index of the milestone being worked on: the first one not finished, or the last one. */
export function currentMilestoneIndex(plan: Plan): number {
  const index = plan.milestones.findIndex((m) => milestoneProgress(m) < 1);
  return index === -1 ? Math.max(0, plan.milestones.length - 1) : index;
}

/** The next task to do: the first "doing" task, else the first "todo", in the current milestone. */
export function nextTask(plan: Plan): Task | null {
  const milestone = plan.milestones[currentMilestoneIndex(plan)];
  if (!milestone) return null;
  return milestone.tasks.find((t) => t.status === "doing") ?? milestone.tasks.find((t) => t.status === "todo") ?? null;
}

/** The plan as Markdown, written to PLAN.md next to the JSON so people can read it anywhere. */
export function planToMarkdown(plan: Plan): string {
  const lines = [`# ${plan.title || "Plan"}`, "", plan.idea, ""];
  plan.milestones.forEach((m, i) => {
    lines.push(`## ${i + 1}. ${m.name}${m.doneAt ? " (done)" : ""}`, "", `You'll learn: ${m.learn}`, "");
    for (const t of m.tasks) lines.push(`- [${t.status === "done" ? "x" : " "}] ${t.id} ${t.title}`);
    lines.push("");
  });
  if (plan.layout.length) lines.push("## Layout", "", "```", ...plan.layout, "```", "");
  if (plan.backlog.length) lines.push("## Later", "", ...plan.backlog.map((b) => `- ${b}`), "");
  return lines.join("\n");
}

/** Reads saved plan text, filling anything missing. Returns null for text that isn't a plan. */
export function parsePlan(json: string): Plan | null {
  try {
    const raw = JSON.parse(json) as Partial<Plan>;
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.milestones)) return null;
    const base = emptyPlan(raw.idea ?? "", new Date(raw.createdAt ?? Date.now()));
    const { learningMode, ...rest } = raw as Partial<Plan> & { learningMode?: unknown };
    return { ...base, ...rest, mode: modeOf(rest.mode, learningMode), version: PLAN_VERSION };
  } catch {
    return null;
  }
}
