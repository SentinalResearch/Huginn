/**
 * Close screen: the mentor's wrap-up, asked for in one call and answered as strict JSON:
 *   - the large-model review verdict ("passed" or "needs work") with its reasons,
 *   - a short brief for "From your mentor",
 *   - two ideas for "What's next".
 * One call instead of three keeps a local model's time and memory use down.
 *
 * Pure halves, tested in wrapUp.test.ts: `wrapUpPrompt` builds the messages from the plan, the
 * checks and the code; `parseWrapUp` reads the reply (forgiving about ``` fences, strict about
 * content). useWrapUp.ts sends the call.
 */
import type { Problem, TestRun } from "../../modules/checks";
import type { ChatMessage } from "../../modules/model_settings";
import { Plan, extractJsonObject, milestoneProgress } from "../../modules/project_space";

/** Most code sent with the review, in characters, so a small model's context is not overrun. */
export const MAX_REVIEW_CODE_CHARS = 12_000;
/** Most reasons and ideas kept from the reply. */
const MAX_REASONS = 4;
const MAX_IDEAS = 2;

/** One project file's text, for the review. */
export interface CodeFile {
  /** Relative path, e.g. "habits.py". */
  path: string;
  text: string;
}

/** One "What's next" idea. */
export interface NextIdea {
  title: string;
  about: string;
}

/** The parsed wrap-up. */
export interface WrapUp {
  verdict: "passed" | "needs work";
  reasons: string[];
  brief: string;
  next: NextIdea[];
}

/** The project's state in plain lines: the prompt's facts, and (with the code size) the cache key. */
export function wrapUpFacts(plan: Plan, tests: TestRun | null, problems: Problem[], uncommitted: number | null): string {
  const milestones = plan.milestones.map((m, i) => `${i + 1}. ${m.name}${milestoneProgress(m) === 1 ? " (done)" : " (not done)"}`);
  const done = plan.milestones.flatMap((m) => m.tasks.filter((t) => t.status === "done").map((t) => t.title));
  return [
    `Project: ${plan.title || "untitled"}`,
    `Milestones:\n${milestones.join("\n")}`,
    `Finished tasks: ${done.join("; ") || "none"}`,
    `Concepts learned: ${plan.learned.join(", ") || "none recorded"}`,
    tests ? `Tests: ${tests.passed} pass, ${tests.failed} fail` : "Tests: not run",
    `Ruff problems: ${problems.filter((p) => p.severity !== "hint").length}`,
    `Uncommitted files: ${uncommitted ?? "unknown"}`,
  ].join("\n");
}

/** The code, file by file, cut at MAX_REVIEW_CODE_CHARS (the cut is said, so the model knows). */
export function codeBlock(files: CodeFile[]): string {
  let block = "";
  for (const file of files) {
    const part = `\n--- ${file.path} ---\n${file.text}\n`;
    if (block.length + part.length > MAX_REVIEW_CODE_CHARS) return `${block}\n(more files not shown)`;
    block += part;
  }
  return block || "(no Python files)";
}

/** The messages asking the Mentor for the wrap-up. */
export function wrapUpPrompt(facts: string, files: CodeFile[]): ChatMessage[] {
  const system =
    "You are a senior programming mentor doing the final review of a student's small Python project. " +
    "Answer with one JSON object only, no other text, in exactly this shape:\n" +
    '{"verdict": "passed" or "needs work", "reasons": ["short reason", "..."], ' +
    '"brief": "at most 50 words to the student: what they grew in, and what to try next; wrap one key idea in ==double equals==", ' +
    '"next": [{"title": "a follow-up project name", "about": "one sentence: what it adds and which concept it teaches"}, {"title": "...", "about": "..."}]}\n' +
    'Rules: "passed" only when the code works as planned and is reasonably clean; give 1 to 4 reasons either way; ' +
    "exactly 2 next ideas, each a small step up from what they learned. Do not invent facts.";
  return [
    { role: "system", content: system },
    { role: "user", content: `${facts}\n\nCode:${codeBlock(files)}` },
  ];
}

/** Trimmed strings from a JSON list, empty ones dropped, at most `max`. */
function strings(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter(Boolean).slice(0, max);
}

/** The ideas that have a title, at most MAX_IDEAS. */
function ideas(value: unknown): NextIdea[] {
  if (!Array.isArray(value)) return [];
  const list: NextIdea[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const { title, about } = item as Record<string, unknown>;
    if (typeof title === "string" && title.trim()) list.push({ title: title.trim(), about: typeof about === "string" ? about.trim() : "" });
  }
  return list.slice(0, MAX_IDEAS);
}

/**
 * Reads the wrap-up reply. The verdict is "passed" only when the model said so plainly; any
 * other wording counts as "needs work", so an unclear answer never passes the check.
 * Returns null when the reply holds no JSON object. Never throws.
 */
export function parseWrapUp(reply: string): WrapUp | null {
  const json = extractJsonObject(reply);
  if (!json) return null;
  const verdict = typeof json.verdict === "string" && json.verdict.trim().toLowerCase() === "passed" ? "passed" : "needs work";
  return {
    verdict,
    reasons: strings(json.reasons, MAX_REASONS),
    brief: typeof json.brief === "string" ? json.brief.trim() : "",
    next: ideas(json.next),
  };
}
