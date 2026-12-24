/**
 * Plan screen: small pure text helpers for what the screen shows.
 *
 * The project path with "~", the mentor's words split into paragraphs with highlighted words,
 * the milestone "You'll learn" line with its marks, the meta line under the title, the Python
 * version from `.learneditor.json`, and the chat answer without inline thinking.
 *
 * Pure functions only; tested in text.test.ts. Used by PlanChat.tsx, PlanCanvas.tsx and PlanScreen.tsx.
 */
import type { Plan } from "../../modules/project_space";

/** A piece of text and whether to draw it with <mark>. */
export interface Segment {
  text: string;
  marked: boolean;
}

/**
 * Shortens a macOS home folder to "~", as the mockup shows paths ("~/Projects/habit-tracker").
 *
 * @param path An absolute path.
 * @returns The path with "/Users/<name>" replaced by "~", or unchanged outside a home folder.
 */
export function tildePath(path: string): string {
  return path.replace(/^\/Users\/[^/]+(?=\/|$)/, "~");
}

/**
 * Splits text with **marked** words into segments. The planner is told to mark key words this way.
 *
 * @param text One paragraph.
 * @returns Segments in order; marked ones were inside ** **.
 */
export function starSegments(text: string): Segment[] {
  const segments: Segment[] = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) segments.push({ text: text.slice(last, match.index), marked: false });
    segments.push({ text: match[1], marked: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), marked: false });
  // Single stars and heading signs left over from Markdown would show as stray symbols.
  return segments.map((s) => ({ ...s, text: s.text.replace(/\*/g, "").replace(/^#+\s*/, "") }));
}

/**
 * Splits a mentor message into paragraphs at blank lines.
 *
 * @param text The whole message.
 * @returns Non-empty paragraphs, trimmed.
 */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * Splits "Functions and lists" around the words to mark (["lists"]).
 *
 * @param text The "You'll learn" text.
 * @param marks Words to highlight; each is marked at its first place in the text.
 * @returns Segments in order.
 */
export function markSegments(text: string, marks: string[]): Segment[] {
  const ranges = marks
    .map((word) => ({ start: text.indexOf(word), end: text.indexOf(word) + word.length }))
    .filter((r) => r.start >= 0 && r.end > r.start)
    .sort((a, b) => a.start - b.start);
  const segments: Segment[] = [];
  let last = 0;
  for (const range of ranges) {
    if (range.start < last) continue; // Overlapping marks: keep the first.
    if (range.start > last) segments.push({ text: text.slice(last, range.start), marked: false });
    segments.push({ text: text.slice(range.start, range.end), marked: true });
    last = range.end;
  }
  if (last < text.length) segments.push({ text: text.slice(last), marked: false });
  return segments;
}

/** "1 milestone" or "4 milestones". */
function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * The line under the plan's title: "4 milestones · about 6 sessions · Python 3.12".
 *
 * @param plan The plan.
 * @param python The Python version, or null to leave it out.
 * @returns The line; parts without data are left out.
 */
export function metaLine(plan: Plan, python: string | null): string {
  const parts = [count(plan.milestones.length, "milestone")];
  if (plan.sessions) parts.push(`about ${count(plan.sessions, "session")}`);
  if (python) parts.push(`Python ${python}`);
  return parts.join(" · ");
}

/**
 * The note chip in the chat after drawing: "Plan drawn · 4 milestones, 7 files".
 *
 * When a change removed something, the chip names it ("Removed: Print a report"), because small
 * models sometimes remove more than was asked, and the person should notice while Undo is there.
 *
 * @param plan The plan just drawn.
 * @param previous The plan before this change, or null when it is the first drawing.
 * @returns The chip's text.
 */
export function noteText(plan: Plan, previous: Plan | null): string {
  const files = (plan.layoutFiles ?? []).length;
  const summary = `Plan ${previous ? "updated" : "drawn"} · ${count(plan.milestones.length, "milestone")}, ${count(files, "file")}`;
  const removed = previous ? removedNames(previous, plan) : [];
  return removed.length ? `${summary} · Removed: ${removed.join(", ")}` : summary;
}

/** The names of milestones that are gone, and the titles of tasks gone from milestones that stayed. */
function removedNames(previous: Plan, plan: Plan): string[] {
  const kept = new Set(plan.milestones.flatMap((m) => [m.id, ...m.tasks.map((t) => t.id)]));
  return previous.milestones.flatMap((m) => (kept.has(m.id) ? m.tasks.filter((t) => !kept.has(t.id)).map((t) => t.title) : [m.name]));
}

/** How many changes Undo can take back; more would only hold old plans in memory. */
const MAX_UNDO = 20;

/** `plans` with `previous` added as the newest one to go back to, keeping the last MAX_UNDO. */
export function rememberPlan(plans: Plan[], previous: Plan): Plan[] {
  return [...plans, previous].slice(-MAX_UNDO);
}

/**
 * Reads the Python version from the project's `.learneditor.json` text.
 * Another screen writes `{ "python": "/abs/path/to/python3.12", ... }`; a `pythonVersion`
 * field wins if present, else the version is read from the interpreter's name.
 *
 * @param json The file's text.
 * @returns A version such as "3.12", or null when it can't be told.
 */
export function pythonVersionFrom(json: string): string | null {
  try {
    const settings = JSON.parse(json) as Record<string, unknown>;
    const stated = typeof settings.pythonVersion === "string" ? /\d+\.\d+(\.\d+)?/.exec(settings.pythonVersion)?.[0] : undefined;
    if (stated) return stated.split(".").slice(0, 2).join(".");
    const path = typeof settings.python === "string" ? settings.python : "";
    return /python(\d+\.\d+)/.exec(path)?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * The answer text without thinking that some models write inline in <think> tags.
 *
 * @param text The streamed answer so far.
 * @returns What to show; an unclosed <think> hides everything after it, as it is still thinking.
 */
export function visibleAnswer(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/<think>[\s\S]*$/, "")
    .trim();
}
