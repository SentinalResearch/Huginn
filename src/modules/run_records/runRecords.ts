/**
 * `run_records` module: turns what the terminal shows into a short, clean record the Mentor
 * can read ("What the student's terminal showed lately").
 *
 * Why: the Mentor could only see pytest and Ruff results. When a learner runs
 * `python tracker.py` and gets a traceback, that traceback is exactly what they need help with.
 * The terminal module reads its screen lines (TerminalPanel.tsx, the only xterm.js code) and
 * this file trims them: no blank tail, the newest lines only, and a size a small local model can
 * read. Pure functions only; tested in runRecords.test.ts.
 *
 * Not yet: the command, its exit code and the code version it ran against, per run (the plan
 * for this module in AGENTS.md). Those need shell integration (prompt markers from zsh), which
 * would change the person's shell set-up; this first part only reads what is on screen.
 */

/** At most this many of the newest lines are kept: a whole traceback, not the whole session. */
export const MAX_RECORD_LINES = 40;

/** At most this many characters (about 750 tokens), so the Mentor's prompt stays small. */
export const MAX_RECORD_CHARS = 3000;

/** Marks that the start was cut, so the model knows older output exists. */
const CUT_NOTE = "… (older output not shown)";

/**
 * The recent terminal output as one block of text.
 *
 * @param lines The terminal's lines, oldest first, as plain text (no colour codes).
 * @returns The newest lines with trailing spaces and the blank tail removed, cut to
 *   MAX_RECORD_LINES and MAX_RECORD_CHARS (keeping the end, where the error is), with a note
 *   when the start was cut. "" when the terminal shows nothing.
 */
export function recentOutput(lines: string[]): string {
  const trimmed = lines.map((line) => line.trimEnd());
  while (trimmed.length && trimmed[trimmed.length - 1] === "") trimmed.pop();
  while (trimmed.length && trimmed[0] === "") trimmed.shift();
  if (trimmed.length === 0) return "";
  const kept = trimmed.slice(-MAX_RECORD_LINES);
  let text = kept.join("\n");
  let cut = kept.length < trimmed.length;
  if (text.length > MAX_RECORD_CHARS) {
    text = text.slice(-MAX_RECORD_CHARS);
    // Start at a whole line, not in the middle of one.
    text = text.slice(text.indexOf("\n") + 1);
    cut = true;
  }
  return cut ? `${CUT_NOTE}\n${text}` : text;
}

/**
 * Joins screen rows that the terminal wrapped because they were wider than the panel, so a
 * long error line reads as one line again.
 *
 * @param rows Each screen row's text and whether it continues the row above.
 * @returns The logical lines, oldest first.
 */
export function joinWrappedRows(rows: { text: string; wrapped: boolean }[]): string[] {
  const lines: string[] = [];
  for (const row of rows) {
    if (row.wrapped && lines.length) lines[lines.length - 1] += row.text;
    else lines.push(row.text);
  }
  return lines;
}
