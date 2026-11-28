/**
 * `git` module: the prompt that asks the Mentor model for a commit message, and the clean-up
 * of its answer. Small local models wrap answers in quotes, labels or code fences; the clean-up
 * keeps just "Subject\n\nOne body line".
 *
 * Pure functions, tested in commitMessage.test.ts. Used by useCommitDraft.ts.
 */
import type { ChatMessage } from "../model_settings";
import type { FileChange } from "./api";

/** Most characters of diff sent to the model. A small model writes a better subject from a
 * short diff than from a long one, and the prompt stays fast. */
export const MAX_PROMPT_DIFF_CHARS = 6000;

/** Longest subject line kept: git's usual limit, so `git log --oneline` stays readable. */
export const MAX_SUBJECT_CHARS = 72;

/** Longest answer asked for, in tokens. A subject and one line need far fewer. */
export const COMMIT_MESSAGE_MAX_TOKENS = 160;

/** What the model is told. Kept short and concrete for small local models. */
const SYSTEM_PROMPT = [
  "You write git commit messages for a beginner's Python project.",
  "Answer with exactly two lines:",
  "1. A short subject in the imperative mood, under 60 characters, no full stop (for example: Save a habit check-in).",
  "2. One plain sentence saying what changed.",
  "No quotes, no labels, no markdown, no code.",
].join("\n");

/** The chat messages asking for a commit message for `changes`. */
export function commitMessagePrompt(changes: FileChange[]): ChatMessage[] {
  let diffText = "";
  for (const change of changes) {
    const body = change.binary ? "(binary file)" : change.diff;
    diffText += `${change.kind} ${change.path}\n${body}\n`;
  }
  return [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: `The changes:\n\n${diffText.slice(0, MAX_PROMPT_DIFF_CHARS)}` },
  ];
}

/** Labels small models like to put in front: "Subject:", "Commit message:", "Body:", "1.". */
const LABEL = /^(?:\d+[.)]\s*|(?:subject|title|summary|body|description|commit message|message)\s*:\s*)/i;

/**
 * Cleans a model's answer into "Subject\n\nBody" (or just "Subject"). Returns "" when the
 * answer has no usable text, so the textarea stays empty for the person to write.
 */
export function cleanCommitMessage(answer: string): string {
  const lines = answer
    .split("\n")
    .filter((line) => !line.trim().startsWith("```"))
    .map(cleanLine)
    .filter((line) => line.length > 0);
  if (lines.length === 0) return "";
  const subject = lines[0].replace(/\.$/, "").slice(0, MAX_SUBJECT_CHARS);
  const body = lines[1];
  return body ? `${subject}\n\n${body}` : subject;
}

/** Strips list marks, labels and wrapping quotes from one line. */
function cleanLine(line: string): string {
  return line
    .trim()
    .replace(/^[-*•]\s+/, "")
    .replace(LABEL, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
}
