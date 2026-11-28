/**
 * `prompts` module: the instruction for the Map page's line notes.
 *
 * On the Map page (src/screens/map), the picked function is shown line by line with a short
 * plain-language note beside each line, as in the design's "Concept 2". The Mentor model writes
 * those notes, once per version of the function (code_map/lineNotes.ts caches them), from this
 * prompt. The JSON shape here must match what lineNotes.ts `parseLineNotes` accepts; change both
 * together.
 *
 * Written for small local models: key rule first, one tiny example of the exact JSON.
 * When the prompt's meaning changes, bump CODE_MAP_PROMPTS_VERSION (it is part of the cache key,
 * so old notes are written again). Pure; tested in codeMap.test.ts.
 */
import { numberLines } from "./prompts";
import type { PromptMessage } from "./prompts";

/** Bumped whenever the line-notes prompt's meaning changes. */
export const CODE_MAP_PROMPTS_VERSION = 1;

/** What the line notes are about. */
export interface LineNotesRequest {
  /** File the function is in, e.g. "habits.py". */
  file: string;
  /** Its text, from the def line. */
  source: string;
  /** The file line number of the def line, so the notes use real line numbers. */
  firstLine: number;
  /** Where tests fail inside it, as plain lines ("line 20: KeyError: 'run' (test_checkin_new_habit)"), or []. */
  failures: string[];
}

/**
 * Asks for a one-line summary of a function and a short note for the lines worth explaining.
 * Expected answer: {"summary": "...", "notes": [{"line": 17, "note": "..."}]}.
 */
export function lineNotesPrompt(request: LineNotesRequest): PromptMessage[] {
  const system =
    "You explain a student's Python function line by line in a learning-first code editor. " +
    "Write for a beginner: plain words, present tense, no jargon without a word on what it means.\n" +
    "Rules:\n" +
    "1. summary: one sentence on what the whole function does and why it exists.\n" +
    "2. notes: for each line worth explaining, at most 14 words on what that line does. " +
    "Skip blank lines, lone brackets and lines whose meaning is obvious from the line before.\n" +
    "3. Use the line numbers shown before each line. Never rewrite or fix the code.\n" +
    "4. Inline code goes in `backticks`.\n" +
    'Answer with JSON only, no other text, like: {"summary": "Saves today\'s date under one habit.", ' +
    '"notes": [{"line": 18, "note": "Gets every habit from the file as a dictionary."}]}';
  const failures = request.failures.length ? `\n\nWhere tests fail inside it:\n${request.failures.join("\n")}` : "";
  const user = `The function, from ${request.file}:\n\`\`\`\n${numberFrom(request.source, request.firstLine)}\n\`\`\`${failures}`;
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Numbers lines starting at `first` (numberLines counts from 1), so the model sees file lines. */
function numberFrom(source: string, first: number): string {
  const padding = "\n".repeat(first - 1);
  return numberLines(padding + source)
    .split("\n")
    .slice(first - 1)
    .join("\n");
}
