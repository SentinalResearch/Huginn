/**
 * Project screen: "From your mentor", a short brief the Mentor model writes from the plan, the
 * tests and git, as pure functions (tested in brief.test.ts).
 *
 * - `briefFacts` sums up the project state in a few lines. The same lines are the cache key:
 *   the brief is asked for again only when one of them changes, not on every visit.
 * - `briefPrompt` asks for at most 60 words with one key idea marked ==like this==, which is
 *   the mentor's usual highlight (see the prompts module).
 * - `briefSegments` splits the answer into plain text, <mark> and `code` pieces for display.
 */
import type { TestRun } from "../../modules/checks";
import type { ChatMessage } from "../../modules/model_settings";
import { Plan, currentMilestoneIndex, nextTask } from "../../modules/project_space";
import type { ChangeSummary } from "./needs";

/** The brief's word limit, from the design ("≤ 60 words"). Also used as a hard cut on display. */
export const BRIEF_WORDS = 60;

/** The project's state in plain lines, for the prompt and as the cache key. */
export function briefFacts(plan: Plan, tests: TestRun | null, changes: ChangeSummary | null): string {
  const index = currentMilestoneIndex(plan);
  const milestone = plan.milestones[index];
  const done = milestone ? milestone.tasks.filter((t) => t.status === "done").length : 0;
  const next = nextTask(plan);
  const failing = tests ? tests.tests.filter((t) => !t.passed).map((t) => t.name) : [];
  return [
    `Project: ${plan.title || "untitled"}`,
    milestone ? `Milestone ${index + 1} of ${plan.milestones.length}: ${milestone.name} (${done} of ${milestone.tasks.length} tasks done)` : "No milestones yet",
    `Next task: ${next ? next.title : "none"}`,
    tests ? `Tests: ${tests.passed} pass, ${tests.failed} fail${failing.length ? ` (${failing.slice(0, 3).join(", ")})` : ""}` : "Tests: not run yet",
    changes ? `Uncommitted changes: ${changes.files} files` : "Uncommitted changes: unknown",
  ].join("\n");
}

/** The messages that ask the Mentor for the brief. */
export function briefPrompt(facts: string): ChatMessage[] {
  const system =
    "You are a warm, brief programming mentor. Write the student a short status brief for their project page: " +
    `at most ${BRIEF_WORDS} words, two or three plain sentences, no lists, no headings. Say how it is going, then the ` +
    "one thing to do next and why. Wrap the single key idea in ==double equals==. Do not invent facts.";
  return [
    { role: "system", content: system },
    { role: "user", content: facts },
  ];
}

/** Keeps at most `limit` words, ending with "…" when it had to cut. */
export function clipWords(text: string, limit: number): string {
  const words = text.trim().split(/\s+/);
  return words.length <= limit ? text.trim() : `${words.slice(0, limit).join(" ")}…`;
}

/** A piece of the brief: plain text, a highlighted phrase, or inline code. */
export interface BriefSegment {
  kind: "text" | "mark" | "code";
  text: string;
}

/** Splits text at ==marks==, **bold** (also drawn as a mark) and `code`. */
export function briefSegments(text: string): BriefSegment[] {
  const segments: BriefSegment[] = [];
  const pattern = /==(.+?)==|\*\*(.+?)\*\*|`([^`]+)`/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) segments.push({ kind: "text", text: text.slice(last, at) });
    if (match[3] !== undefined) segments.push({ kind: "code", text: match[3] });
    else segments.push({ kind: "mark", text: match[1] ?? match[2] });
    last = at + match[0].length;
  }
  if (last < text.length) segments.push({ kind: "text", text: text.slice(last) });
  return segments;
}
