/**
 * `terminal` module: the prompt for the "Mentor read this run: …" line under the Terminal
 * panel, and the clean-up of the model's answer.
 *
 * After a failing test run the Mentor model reads the failure and names, in one short line,
 * what it is about, without giving the fix (the learner should find it). Small local models
 * add quotes, labels and extra sentences; the clean-up keeps one line of at most 30 words.
 *
 * Pure functions, tested in runReading.test.ts. Used by useRunReading.ts.
 */
import type { TestRun } from "../checks";
import type { ChatMessage } from "../model_settings";

/** Most words kept for the line, so it fits the panel's 28 px strip. */
export const MAX_READING_WORDS = 30;

/** Longest answer asked for, in tokens. One short line needs far fewer. */
export const READING_MAX_TOKENS = 80;

/** What the model is told. Short and concrete for small local models. */
const SYSTEM_PROMPT = [
  "You are a calm coding mentor for a beginner learning Python.",
  "You read the output of a test run that failed.",
  "Answer with one short line, at most 20 words, that names what the failure is about in plain words, so the learner knows where to look.",
  "Do not give the fix. No code, no quotes, no markdown.",
].join("\n");

/** The chat messages asking the mentor to read `run`. */
export function runReadingPrompt(run: TestRun): ChatMessage[] {
  const failing = run.tests.filter((test) => !test.passed);
  const summary = failing.map((test) => `- ${test.file}::${test.name}: ${test.message}`).join("\n");
  const output = run.output ? `\n\nOutput:\n${run.output}` : "";
  return [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: `${run.passed} passed, ${run.failed} failed.\n${summary}${output}` },
  ];
}

/** Words a model may echo at the start of its answer. */
const ECHOED_PREFIX = /^(?:mentor read this run|reading|summary|answer)\s*:\s*/i;

/** One clean line from the model's answer, or "" when there is nothing usable. */
export function cleanReading(answer: string): string {
  const firstLine = answer.split("\n").map((line) => line.trim()).find((line) => line.length > 0) ?? "";
  // Quotes can wrap the echoed prefix or sit after it, so they are stripped before and after.
  const line = stripQuotes(stripQuotes(firstLine).replace(ECHOED_PREFIX, "").replace(/\*\*|__|`/g, ""));
  const words = line.split(/\s+/).filter((word) => word.length > 0);
  if (words.length <= MAX_READING_WORDS) return words.join(" ");
  return `${words.slice(0, MAX_READING_WORDS).join(" ")}…`;
}

/** Removes straight and curly quotes around `text`. */
function stripQuotes(text: string): string {
  return text.replace(/^["'“”]+|["'“”]+$/g, "").trim();
}
