/**
 * `project_space` module: reads the plan a model wrote as JSON into a clean `PlanDraft`.
 *
 * The Plan screen asks the Planner for JSON (prompt in src/modules/prompts/planning.ts). Small
 * local models often wrap the JSON in prose or ``` fences, add thinking tags, leave trailing
 * commas, or use a slightly different field name. This file finds the JSON object anyway,
 * checks every field, and drops what it cannot use, so the screen never draws garbage.
 * `planMerge.ts` then turns a draft into a full `Plan`.
 *
 * Pure functions only; tested in planDraft.test.ts.
 */
import type { Plan } from "./plan";

/** One task as the model wrote it, cleaned. */
export interface DraftTask {
  /**
   * The id the model copied from the current plan ("T-3"), or "" for a new task. Revisions send
   * each task's id, so the merge can keep its status and ticked steps even if the title changed.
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
}

/** Limits that keep a confused model from drawing a wall of text. */
const MAX_MILESTONES = 8;
const MAX_TASKS = 8;
const MAX_SUGGESTIONS = 3;
/** Chips are short; a longer "suggestion" is usually a sentence that belongs in the chat. */
const MAX_SUGGESTION_CHARS = 48;
const MAX_SESSIONS = 60;

/**
 * Finds the first JSON object in a model's reply and parses it.
 *
 * @param reply The model's whole answer text.
 * @returns The parsed object, or null if no JSON object could be read.
 */
export function extractJsonObject(reply: string): Record<string, unknown> | null {
  // Thinking models sometimes put their thinking inline in <think> tags; it may contain braces.
  const text = reply.replace(/<think>[\s\S]*?<\/think>/g, "");
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  for (const candidate of [fenced?.[1], text]) {
    const block = candidate ? firstBalancedObject(candidate) : null;
    const parsed = block ? parseLoosely(block) : null;
    if (parsed) return parsed;
  }
  return null;
}

/** The first `{ … }` with balanced braces, ignoring braces inside strings. Null if none closes. */
function firstBalancedObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++; // Skip the escaped character, which may be a quote.
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/** JSON.parse, then once more without trailing commas (a common small-model slip). */
function parseLoosely(block: string): Record<string, unknown> | null {
  for (const attempt of [block, block.replace(/,\s*([}\]])/g, "$1")]) {
    try {
      const value: unknown = JSON.parse(attempt);
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch {
      // Try the next, repaired attempt.
    }
  }
  return null;
}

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

/** One task from a string ("Add a habit") or an object. Null if it has no title. */
function readTask(raw: unknown): DraftTask | null {
  const item = (typeof raw === "string" ? { title: raw } : raw) as Record<string, unknown> | null;
  if (!item || typeof item !== "object") return null;
  const title = text(item.title ?? item.name);
  if (!title) return null;
  return {
    id: text(item.id),
    title,
    what: text(item.what ?? item.description),
    doneWhen: list(item.doneWhen ?? item.done_when),
    steps: list(item.steps),
    learn: list(item.learn),
    files: paths(item.files),
  };
}

/** One milestone. Null if it has no name. */
function readMilestone(raw: unknown): DraftMilestone | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const name = text(item.name ?? item.title ?? item.goal);
  if (!name) return null;
  const learn = splitMarks(text(item.learn ?? item.teaches));
  const marks = [...new Set([...learn.marks, ...list(item.mark ?? item.marks)])].filter((m) => learn.text.includes(m));
  const tasks = (Array.isArray(item.tasks) ? item.tasks : []).map(readTask).filter((t): t is DraftTask => t !== null);
  return { id: text(item.id), name, learn: learn.text, marks, files: paths(item.files), tasks: tasks.slice(0, MAX_TASKS) };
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
 * @returns The draft, or null when there is no JSON object or it has no usable milestone.
 *   The layout falls back to the files the milestones name when the model left it out.
 */
export function parsePlanReply(reply: string): PlanDraft | null {
  const raw = extractJsonObject(reply);
  if (!raw) return null;
  // Some models nest everything under "plan".
  const root = raw.plan && typeof raw.plan === "object" ? (raw.plan as Record<string, unknown>) : raw;
  const source = Array.isArray(root.milestones) ? root.milestones : Array.isArray(root.goals) ? root.goals : [];
  const milestones = source.map(readMilestone).filter((m): m is DraftMilestone => m !== null).slice(0, MAX_MILESTONES);
  if (milestones.length === 0) return null;
  const named = milestones.flatMap((m) => [...m.files, ...m.tasks.flatMap((t) => t.files)]);
  const layout = paths(root.layout ?? root.files);
  return {
    title: splitMarks(text(root.title)).text,
    sessions: readSessions(root.sessions),
    milestones,
    layout: layout.length ? layout : [...new Set(named)],
    suggestions: list(root.suggestions)
      .filter((s) => s.length <= MAX_SUGGESTION_CHARS)
      .slice(0, MAX_SUGGESTIONS),
  };
}

/**
 * The current plan in the same JSON shape the model writes, to send back when revising.
 * Key words are marked with ** again so the model keeps them. Ids and task statuses are
 * included, so the model can see which work is finished and copy the ids back (the merge
 * matches by id first). Ticked steps are not sent: the merge keeps them by id.
 *
 * @param plan The current plan.
 * @returns Compact JSON text.
 */
export function planToDraftJson(plan: Plan): string {
  const milestones = plan.milestones.map((m) => ({
    id: m.id,
    name: m.name,
    learn: (m.learnMarks ?? []).reduce((learn, word) => learn.replace(word, `**${word}**`), m.learn),
    files: m.files,
    tasks: m.tasks.map((t) => ({ id: t.id, status: t.status, title: t.title, what: t.what, doneWhen: t.doneWhen, steps: t.steps, learn: t.learn, files: t.files })),
  }));
  return JSON.stringify({ title: plan.title, sessions: plan.sessions, milestones, layout: plan.layoutFiles ?? [], suggestions: plan.suggestions ?? [] });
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
