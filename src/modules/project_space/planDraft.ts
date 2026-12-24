/**
 * `project_space` module: reads the plan a model wrote as JSON into a clean `PlanDraft`.
 *
 * The Plan screen asks the Planner for JSON (prompt in src/modules/prompts/planning.ts). Small
 * local models often wrap the JSON in prose or ``` fences, add thinking tags, leave trailing
 * commas, or use a slightly different field name. The JSON is found
 * and repaired in modelJson.ts; this file checks every field, and drops what it cannot use, so the screen never draws garbage.
 * `planMerge.ts` then turns a draft into a full `Plan`.
 *
 * Pure functions only; tested in planDraft.test.ts.
 */
import { extractJsonObject } from "./modelJson";
import type { Plan } from "./plan";

/** One task as the model wrote it, cleaned. */
export interface DraftTask {
  /**
   * The id the model copied from the current plan ("T-3"), or "" for a new task. Revisions name
   * each task by its id, so the merge can keep its status and ticked steps even if the title changed.
   */
  id: string;
  title: string;
  what: string;
  doneWhen: string[];
  steps: string[];
  learn: string[];
  files: string[];
}

/** One milestone as the model wrote it, cleaned. `learn` has the ** marks removed; they are in `marks`. */
export interface DraftMilestone {
  /** The id copied from the current plan ("M-2"), or "" for a new milestone. */
  id: string;
  name: string;
  learn: string;
  marks: string[];
  files: string[];
  tasks: DraftTask[];
}

/** The whole plan as the model wrote it, cleaned. */
export interface PlanDraft {
  title: string;
  /** About how many one-hour sessions; null when the model gave no usable number. */
  sessions: number | null;
  milestones: DraftMilestone[];
  /** Plain relative paths, folders ending in "/". */
  layout: string[];
  suggestions: string[];
  /** Ids, names or file paths a revision takes out of the plan. Anything else it leaves out stays. */
  remove: string[];
}

/** Limits that keep a confused model from drawing a wall of text. */
const MAX_MILESTONES = 8;
const MAX_TASKS = 8;
const MAX_SUGGESTIONS = 3;
/** Chips are short; a longer "suggestion" is usually a sentence that belongs in the chat. */
const MAX_SUGGESTION_CHARS = 48;
const MAX_SESSIONS = 60;

/** A trimmed string from a string or number; "" for anything else. */
function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  return "";
}

/** A list of non-empty strings. Accepts an array, or one comma-separated string. */
function list(value: unknown): string[] {
  const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return items.map(text).filter((item) => item.length > 0);
}

/**
 * Cleans one path: no tree glyphs, no leading "./" or "/", no "..". Returns "" if unusable.
 * Models copy the drawn tree ("├ main.py") or add comments ("main.py  # entry point").
 */
export function cleanPath(raw: string): string {
  const path = raw
    .replace(/#.*$/, "")
    .replace(/^[\s│├└─|`*-]+/, "")
    .replace(/^\.\//, "")
    .replace(/^\/+/, "")
    .trim();
  if (!path || path.split("/").includes("..") || /\s{2,}|[<>:"|?*]/.test(path)) return "";
  return path;
}

/** Cleaned, de-duplicated paths. */
function paths(value: unknown): string[] {
  return [...new Set(list(value).map(cleanPath).filter(Boolean))];
}

/** Splits "Functions and **lists**" into the plain text and the marked words. */
export function splitMarks(raw: string): { text: string; marks: string[] } {
  const marks: string[] = [];
  const plain = raw.replace(/\*\*(.+?)\*\*/g, (_match, word: string) => {
    marks.push(word.trim());
    return word;
  });
  return { text: plain.replace(/\*/g, "").trim(), marks };
}

/**
 * One task from a string ("Add a habit") or an object. Null if it has neither a title nor an id
 * (with only an id, it changes some fields of a task the plan already has).
 */
function readTask(raw: unknown): DraftTask | null {
  const item = (typeof raw === "string" ? { title: raw } : raw) as Record<string, unknown> | null;
  if (!item || typeof item !== "object") return null;
  const title = text(item.title ?? item.name);
  const id = text(item.id);
  if (!title && !id) return null;
  return {
    id,
    title,
    what: text(item.what ?? item.description),
    doneWhen: list(item.doneWhen ?? item.done_when),
    steps: list(item.steps),
    learn: list(item.learn),
    files: paths(item.files),
  };
}

/** One milestone. Null if it has neither a name nor an id (see readTask). */
function readMilestone(raw: unknown): DraftMilestone | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const name = text(item.name ?? item.title ?? item.goal);
  const id = text(item.id);
  if (!name && !id) return null;
  const learn = splitMarks(text(item.learn ?? item.teaches));
  const marks = [...new Set([...learn.marks, ...list(item.mark ?? item.marks)])].filter((m) => learn.text.includes(m));
  const tasks = (Array.isArray(item.tasks) ? item.tasks : []).map(readTask).filter((t): t is DraftTask => t !== null);
  return { id, name, learn: learn.text, marks, files: paths(item.files), tasks: tasks.slice(0, MAX_TASKS) };
}

/** A whole number of sessions, or null. Accepts "6" and "about 6". */
function readSessions(value: unknown): number | null {
  const number = typeof value === "number" ? value : parseFloat(/\d+(\.\d+)?/.exec(text(value))?.[0] ?? "");
  if (!Number.isFinite(number) || number < 1) return null;
  return Math.min(MAX_SESSIONS, Math.round(number));
}

/**
 * Reads a model's plan reply into a draft.
 *
 * @param reply The model's whole answer text.
 * @param revising True when a plan exists: then a reply that only renames the plan, or only
 *   removes things, is usable too.
 * @returns The draft, or null when there is no JSON object or nothing usable in it.
 *   The layout falls back to the files the milestones name when the model left it out.
 */
export function parsePlanReply(reply: string, revising = false): PlanDraft | null {
  const raw = extractJsonObject(reply);
  if (!raw) return null;
  // Some models nest everything under "plan".
  const root = raw.plan && typeof raw.plan === "object" ? (raw.plan as Record<string, unknown>) : raw;
  const source = Array.isArray(root.milestones) ? root.milestones : Array.isArray(root.goals) ? root.goals : [];
  const milestones = source.map(readMilestone).filter((m): m is DraftMilestone => m !== null && (revising || m.name !== "")).slice(0, MAX_MILESTONES);
  const title = splitMarks(text(root.title)).text;
  const remove = list(root.remove);
  const usable = milestones.length > 0 || (revising && (title !== "" || remove.length > 0));
  if (!usable) return null;
  const named = milestones.flatMap((m) => [...m.files, ...m.tasks.flatMap((t) => t.files)]);
  const layout = paths(root.layout ?? root.files);
  return {
    title,
    sessions: readSessions(root.sessions),
    milestones,
    layout: layout.length ? layout : [...new Set(named)],
    suggestions: list(root.suggestions)
      .filter((s) => s.length <= MAX_SUGGESTION_CHARS)
      .slice(0, MAX_SUGGESTIONS),
    remove,
  };
}

/**
 * The current plan as plain lines, for the model to point at when revising:
 *
 *   M-2 Check in each day
 *     T-3 (done) Save a check-in: When I run checkin, today's date is saved.
 *
 * Text and not JSON on purpose. Shown the plan as JSON, small models copied it all back (slow,
 * and with mistakes) instead of writing the one change; with lines, the prompt's examples are
 * the only JSON they see. A revision keeps every field it leaves out (planMerge.ts), so steps
 * and checks need not be shown.
 *
 * @param plan The current plan.
 * @param withDetails False leaves out what each task does, for a plan too long for the model.
 * @returns The lines, starting with the title and the planned files.
 */
export function planForRevision(plan: Plan, withDetails: boolean): string {
  const lines = [`Title: ${plan.title}`, `Files: ${(plan.layoutFiles ?? []).join(", ") || "none yet"}`];
  for (const milestone of plan.milestones) {
    lines.push(`${milestone.id} ${milestone.name}`);
    for (const task of milestone.tasks) {
      const done = task.status === "done" ? " (done)" : "";
      lines.push(`  ${task.id}${done} ${task.title}${withDetails && task.what ? `: ${task.what}` : ""}`);
    }
  }
  return lines.join("\n");
}

/**
 * One line per milestone ("1. Add and list habits: Functions and lists"), for the chat prompt.
 *
 * @param plan The current plan, or null.
 * @returns The summary, or null when there is no plan yet.
 */
export function planSummary(plan: Plan | null): string | null {
  if (!plan || plan.milestones.length === 0) return null;
  const lines = plan.milestones.map((m, i) => `${i + 1}. ${m.name}${m.learn ? `: ${m.learn}` : ""}`);
  return [plan.title, ...lines].filter(Boolean).join("\n");
}
