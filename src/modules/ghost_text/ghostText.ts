/**
 * `ghost_text` module: the pure rules behind suggestions. No Monaco, no Tauri, no React,
 * so every rule is tested in ghostText.test.ts.
 *
 * Two help levels produce suggestions (the third, "off", produces none):
 * - Full line: the small model fills in code at the cursor, and we keep only one line, so the
 *   person stays the author and reads each line before taking it.
 * - Hint: the model writes a one-line comment describing the next step instead of the code.
 */

/** A chat message, the same shape as model_settings' ChatMessage. Repeated here so this module
 *  does not depend on model_settings. */
export interface HintMessage {
  role: "system" | "user";
  content: string;
}

/** How much code around the cursor we send. More gives better suggestions but slower answers;
 *  these sizes keep a 1.5B model well under a second once it is loaded. */
export const MAX_PREFIX_CHARS = 3000;
export const MAX_SUFFIX_CHARS = 1000;

/** Longest hint we show. A hint should be a nudge, not a paragraph. */
const MAX_HINT_CHARS = 100;

/** Splits `text` at `offset` into the code before and after the cursor, trimmed to the limits.
 *  The prefix keeps its end (closest to the cursor); the suffix keeps its start. */
export function splitAround(text: string, offset: number): { prefix: string; suffix: string } {
  return {
    prefix: text.slice(Math.max(0, offset - MAX_PREFIX_CHARS), offset),
    suffix: text.slice(offset, offset + MAX_SUFFIX_CHARS),
  };
}

/**
 * The suffix to send for fill-in-the-middle. At the end of a file the suffix is empty, and
 * Ollama then skips fill-in-the-middle altogether: qwen2.5-coder answers in chat prose ("It
 * looks like you're trying to…"), which would show up as ghost text. A single line break is
 * enough to keep it in fill-in-the-middle mode and get code back (checked 2026-11-28).
 */
export function fimSuffix(suffix: string): string {
  return suffix === "" ? "\n" : suffix;
}

/**
 * The help level that applies right now. Learning mode (a per-project switch on the plan) never
 * shows a whole line of code: "Full line" becomes "Hint", so the person writes the code
 * themselves. "Off" stays off. Outside learning mode the person's chosen level applies as is.
 */
export function effectiveLevel(chosen: "line" | "hint" | "off", learningMode: boolean): "line" | "hint" | "off" {
  return learningMode && chosen === "line" ? "hint" : chosen;
}

/**
 * True when a suggestion makes sense here. We only suggest at the end of a line (nothing but
 * spaces after the cursor), because suggestions in the middle of a line mostly get in the way.
 */
export function shouldSuggest(textAfterCursorOnLine: string): boolean {
  return textAfterCursorOnLine.trim() === "";
}

/**
 * Keeps only the first line of a completion, for the Full line level.
 *
 * If the completion starts with a line break (the cursor was at the end of a finished line),
 * the "first line" is the next one, so we keep the break and that line.
 * Returns "" when there is nothing worth showing.
 */
export function firstLineOf(completion: string): string {
  const leadingBreak = completion.match(/^\s*\n/)?.[0] ?? "";
  const rest = completion.slice(leadingBreak.length);
  const line = rest.split("\n")[0].trimEnd();
  if (line.trim() === "") return "";
  // Keep only the final line break of the leading part, so we never insert blank lines.
  return (leadingBreak ? "\n" : "") + line;
}

/** Builds the request for a hint: the code with a marker at the cursor, and strict instructions. */
export function hintMessages(prefix: string, suffix: string): HintMessage[] {
  return [
    {
      role: "system",
      content:
        "You are a patient Python tutor. The student's cursor is at <CURSOR>. " +
        "Reply with exactly one short Python comment line, starting with '# ', that hints at what to write next. " +
        "Describe the idea in plain words. Never write the code itself.",
    },
    { role: "user", content: `${prefix}<CURSOR>${suffix}` },
  ];
}

/**
 * Turns a model's hint answer into one clean comment line.
 * Small models sometimes add code fences or extra lines; we keep the first comment-like line.
 */
export function cleanHint(answer: string): string {
  const lines = answer
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("```"));
  const first = lines.find((l) => l.startsWith("#")) ?? lines[0] ?? "";
  if (!first) return "";
  const comment = first.startsWith("#") ? first : `# ${first}`;
  return comment.length > MAX_HINT_CHARS ? comment.slice(0, MAX_HINT_CHARS - 1) + "…" : comment;
}
