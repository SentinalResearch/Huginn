/**
 * `git` module: plain-text helpers for the changes line and the Commit page: totals, the
 * words for counts, and the diff preview lines.
 *
 * Pure functions, no Tauri or React, tested in changes.test.ts.
 */
import type { FileChange } from "./api";

/** Most diff lines the Commit page previews for one file; the rest is summed up in one line. */
export const MAX_PREVIEW_LINES = 160;

/** Lines added and removed across `changes`. */
export function totals(changes: FileChange[]): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const change of changes) {
    added += change.added;
    removed += change.removed;
  }
  return { added, removed };
}

/** "1 change" or "3 changes". */
export function changesLabel(count: number): string {
  return count === 1 ? "1 change" : `${count} changes`;
}

/** "1 file" or "3 files". */
export function filesLabel(count: number): string {
  return count === 1 ? "1 file" : `${count} files`;
}

/** The Commit page header's quiet part: "3 files · +34 −2". The minus is a real minus sign. */
export function commitSummary(changes: FileChange[]): string {
  const { added, removed } = totals(changes);
  return `${filesLabel(changes.length)} · +${added} −${removed}`;
}

/**
 * The `.cwarn` text when tests fail, or null when none do: "1 test is failing. You can commit
 * work in progress, or fix it first."
 */
export function failingTestsWarning(failed: number): string | null {
  if (failed <= 0) return null;
  const what = failed === 1 ? "1 test is failing" : `${failed} tests are failing`;
  return `${what}. You can commit work in progress, or fix it first.`;
}

/** One line of the diff preview: "a" added, "d" removed, "h" a heading, "c" unchanged context. */
export interface DiffLine {
  kind: "a" | "d" | "h" | "c";
  text: string;
}

/**
 * Turns a unified diff into the preview's lines, styled like the mockup ("+ def add():").
 * git's own header lines (diff --git, index, ---, +++) are dropped; each hunk start becomes a
 * readable "line 12" heading. Stops after `maxLines` and says how many lines are left.
 */
export function diffLines(diff: string, maxLines = MAX_PREVIEW_LINES): DiffLine[] {
  const lines: DiffLine[] = [];
  let inHunk = false;
  const raw = diff.split("\n");
  for (let index = 0; index < raw.length; index++) {
    const line = raw[index];
    if (line.startsWith("@@")) {
      inHunk = true;
      lines.push({ kind: "h", text: hunkHeading(line) });
    } else if (inHunk) {
      const parsed = bodyLine(line);
      if (parsed) lines.push(parsed);
    }
    if (lines.length >= maxLines) {
      const left = raw.length - index - 1;
      if (left > 0) lines.push({ kind: "h", text: `… ${left} more lines` });
      break;
    }
  }
  return lines;
}

/** "@@ -4,6 +4,9 @@ def load():" becomes "line 4 · def load():". */
function hunkHeading(line: string): string {
  // The new-file side of the range: "+<start>[,<count>]".
  const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(line);
  if (!match) return line;
  const [, start, context] = match;
  return context ? `line ${start} · ${context.trim()}` : `line ${start}`;
}

/** One body line of a hunk, or null for lines the preview skips (like "\ No newline…"). */
function bodyLine(line: string): DiffLine | null {
  if (line.startsWith("+")) return { kind: "a", text: `+ ${line.slice(1)}` };
  if (line.startsWith("-")) return { kind: "d", text: `- ${line.slice(1)}` };
  if (line.startsWith(" ")) return { kind: "c", text: `  ${line.slice(1)}` };
  return null;
}
