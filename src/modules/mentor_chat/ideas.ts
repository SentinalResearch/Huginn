/**
 * `mentor_chat` module: the rules for proactive "Another way" ideas (mockup `.sug`).
 *
 * After a save, the Mentor may suggest ONE simpler, safer or more idiomatic way to write a few
 * lines the person just wrote. This file decides when to ask (shouldAskForIdea), which lines
 * changed (changedRange), and turns the model's JSON into an idea we can trust (parseIdea).
 * The model is never trusted with the old lines: we read them from the saved file ourselves,
 * so "Apply" replaces exactly what the diff shows.
 *
 * Pure functions only; tested in ideas.test.ts. useIdeas.ts calls the model.
 */
import { MAX_IDEA_LINES } from "../prompts";
import { extractJsonObject } from "./modelJson";

/** A file the person just saved, for the mentor's proactive "another way" ideas. */
export interface SavedFile {
  /** Absolute path. */
  path: string;
  text: string;
  /** Date.now() when saved; a new value means a new save. */
  at: number;
}

/** One "Another way" idea, ready to show and apply. */
export interface Idea {
  /** Absolute path of the file. */
  path: string;
  /** First and last line replaced, 1-based and inclusive. */
  fromLine: number;
  toLine: number;
  /** The lines as saved (from the file, not the model). */
  oldLines: string[];
  /** The suggested lines. */
  newLines: string[];
  /** One sentence on why, may hold `code`. */
  why: string;
  /** The function the lines sit in ("load_habits"), or "" at the top level. */
  functionName: string;
}

/** At most one model check per this long, so saving often never floods the model or the feed. */
export const IDEA_INTERVAL_MS = 60_000;

/** Files with fewer non-blank lines are skipped: there is nothing to improve yet. */
export const MIN_IDEA_FILE_LINES = 5;

/** What shouldAskForIdea needs to know. */
export interface IdeaGate {
  /** The saved file's path and text. */
  path: string;
  text: string;
  /** When the model was last asked for an idea (Date.now()), or 0 for never. */
  lastAskedAt: number;
  /** True while an earlier idea is still showing: one card at a time. */
  ideaShowing: boolean;
  now: number;
}

/**
 * Decides whether a save should be checked for an idea: Python only, not tiny files, not more
 * than once per IDEA_INTERVAL_MS, and not while another idea waits for an answer.
 * (Once per save is the caller's job: it calls this only when `lastSaved.at` changes.)
 */
export function shouldAskForIdea(gate: IdeaGate): boolean {
  if (!gate.path.toLowerCase().endsWith(".py")) return false;
  if (gate.ideaShowing) return false;
  if (gate.now - gate.lastAskedAt < IDEA_INTERVAL_MS) return false;
  const codeLines = gate.text.split("\n").filter((line) => line.trim() !== "");
  return codeLines.length >= MIN_IDEA_FILE_LINES;
}

/**
 * The lines of `after` that differ from `before` (1-based, inclusive), found by trimming the
 * lines both texts share at the start and at the end. Returns null when nothing was written
 * (same text, or lines were only deleted). Good enough for "what did they just write"; it is
 * not a full diff and does not need to be.
 */
export function changedRange(before: string, after: string): { from: number; to: number } | null {
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) start++;
  let oldEnd = oldLines.length - 1;
  let newEnd = newLines.length - 1;
  while (oldEnd >= start && newEnd >= start && oldLines[oldEnd] === newLines[newEnd]) {
    oldEnd--;
    newEnd--;
  }
  if (newEnd < start) return null;
  return { from: start + 1, to: newEnd + 1 };
}

/** Lines of slack around the changed range: an idea may start just above what was typed. */
const CHANGE_SLACK_LINES = 3;

/** Whether a model's idea is one we accept, given the file and what changed. */
function isUsableRange(fromLine: number, toLine: number, lineCount: number, changed: { from: number; to: number } | null): boolean {
  if (!Number.isInteger(fromLine) || !Number.isInteger(toLine)) return false;
  if (fromLine < 1 || toLine < fromLine || toLine > lineCount) return false;
  if (toLine - fromLine + 1 > MAX_IDEA_LINES) return false;
  if (!changed) return true;
  return toLine >= changed.from - CHANGE_SLACK_LINES && fromLine <= changed.to + CHANGE_SLACK_LINES;
}

/** The spaces or tabs at the start of a line. */
function indentOf(line: string): string {
  return line.match(/^[ \t]*/)?.[0] ?? "";
}

/**
 * Re-indents suggested lines to sit where the old lines were. Models often drop the leading
 * indentation of a snippet; if the first new line has less indent than the first old line, the
 * missing indent is added to every non-blank new line, keeping their relative indentation.
 */
export function matchIndent(newLines: string[], oldFirstLine: string): string[] {
  const want = indentOf(oldFirstLine);
  const have = indentOf(newLines[0] ?? "");
  if (have.length >= want.length) return newLines;
  const extra = want.slice(have.length);
  return newLines.map((line) => (line.trim() === "" ? line : extra + line));
}

/** The name of the Python function `line` (1-based) sits in, or "" at the top level. */
export function enclosingFunction(lines: string[], line: number): string {
  const ownIndent = indentOf(lines[line - 1] ?? "").length;
  for (let i = line - 1; i >= 0; i--) {
    const match = lines[i].match(/^([ \t]*)(?:async\s+)?def\s+(\w+)/);
    // A def counts if it is less indented than the line (or is the line itself).
    if (match && (match[1].length < ownIndent || i === line - 1)) return match[2];
  }
  return "";
}

/**
 * Turns the model's answer into an Idea, or null when it found nothing or the answer can't be
 * trusted (bad JSON, lines out of range, too many lines, away from what changed, or no change).
 * Inputs: the raw answer, the saved file, and the changed range (null when unknown).
 */
export function parseIdea(answer: string, path: string, fileText: string, changed: { from: number; to: number } | null): Idea | null {
  const json = extractJsonObject(answer);
  if (!json || json.found !== true) return null;
  const fromLine = Number(json.fromLine);
  const toLine = Number(json.toLine);
  const newCode = typeof json.newCode === "string" ? json.newCode.replace(/\s+$/, "") : "";
  const why = typeof json.why === "string" ? json.why.trim() : "";
  const lines = fileText.split("\n");
  if (!newCode || !why || !isUsableRange(fromLine, toLine, lines.length, changed)) return null;

  const oldLines = lines.slice(fromLine - 1, toLine);
  const newLines = matchIndent(newCode.split("\n"), oldLines[0]);
  if (newLines.join("\n").trim() === oldLines.join("\n").trim()) return null;
  return { path, fromLine, toLine, oldLines, newLines, why, functionName: enclosingFunction(lines, fromLine) };
}

/**
 * Removes the indentation all non-blank lines share, for showing a snippet in the narrow
 * `.udiff` box (the mockup shows "- with open(…)" without the function's indent).
 * Used for display only; Apply uses the real, indented lines.
 */
export function dedent(lines: string[]): string[] {
  const indents = lines.filter((line) => line.trim() !== "").map((line) => indentOf(line).length);
  const shared = indents.length ? Math.min(...indents) : 0;
  return lines.map((line) => line.slice(Math.min(shared, indentOf(line).length)));
}
