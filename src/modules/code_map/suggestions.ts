/**
 * `code_map` module: remembers which lines came from accepted ghost-text suggestions, so the
 * Map can show "what you wrote vs what was suggested" for each function.
 *
 * How: when the person accepts a suggestion with Tab, ghost_text reports the whole line it
 * finished (App.tsx passes it to `rememberSuggestion`). Later, a line of a function whose text
 * matches a remembered line counts as suggested. Matching by text, not line number, keeps
 * working while lines move as the person edits. The trade-off: a line the person happens to
 * type exactly like an earlier suggestion also counts as suggested. For a learner's picture of
 * their own work, that is close enough.
 *
 * Storage: the browser's localStorage in the app (the app's own data, never the project
 * folder), keyed by project. The functions take a `Storage` so tests can pass a fake one.
 */
import type { MapFunction } from "./types";

/** localStorage key. Bump the version if the stored shape changes. */
const STORAGE_KEY = "huginn.suggestedLines.v1";
/** Most lines remembered per file; the oldest go first. Plenty for a learner project. */
const MAX_LINES_PER_FILE = 400;
/** Lines shorter than this ("return", "pass", ")") say nothing about who wrote them. */
const MIN_LINE_CHARS = 6;

/** One accepted suggestion: the finished line, trimmed, and how many characters were suggested. */
export interface SuggestedLine {
  text: string;
  chars: number;
}

/** project root → file (relative) → remembered lines. */
type Stored = Record<string, Record<string, SuggestedLine[]>>;

/** Reads everything remembered. A missing or broken entry reads as nothing. */
function readAll(storage: Storage): Stored {
  try {
    const value: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}");
    return value && typeof value === "object" ? (value as Stored) : {};
  } catch {
    return {};
  }
}

/**
 * Remembers that `suggested` was accepted and finished the line `fullLine` of `file`.
 * Side effect: writes localStorage. Lines too short to tell apart are ignored.
 */
export function rememberSuggestion(storage: Storage, root: string, file: string, fullLine: string, suggested: string) {
  const text = fullLine.trim();
  const chars = Math.min(suggested.trim().length, text.length);
  if (text.length < MIN_LINE_CHARS || chars === 0) return;
  const all = readAll(storage);
  const lines = (all[root] ??= {})[file] ?? [];
  const kept = lines.filter((line) => line.text !== text);
  all[root][file] = [...kept, { text, chars }].slice(-MAX_LINES_PER_FILE);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Storage full: authorship is a nicety, so the suggestion is simply not remembered.
  }
}

/** The remembered lines of one file. */
export function suggestedLinesOf(storage: Storage, root: string, file: string): SuggestedLine[] {
  return readAll(storage)[root]?.[file] ?? [];
}

/** Who wrote a function: the suggested lines (by file line number) and the suggested share. */
export interface Authorship {
  /** 1-based file line numbers that match an accepted suggestion. */
  suggested: Set<number>;
  /** Percent of the function's characters (spaces left out) the person wrote, 0 to 100. */
  youPercent: number;
}

/** Works out who wrote `fn`, from the remembered suggestions of its file. */
export function authorshipOf(fn: MapFunction, remembered: SuggestedLine[]): Authorship {
  const byText = new Map(remembered.map((line) => [line.text, line.chars]));
  const suggested = new Set<number>();
  let total = 0;
  let fromSuggestions = 0;
  fn.source.split("\n").forEach((line, index) => {
    const text = line.trim();
    total += text.replace(/\s/g, "").length;
    const chars = byText.get(text);
    if (chars === undefined) return;
    suggested.add(fn.line + index);
    fromSuggestions += chars;
  });
  const youPercent = total === 0 ? 100 : Math.round(100 * (1 - Math.min(fromSuggestions, total) / total));
  return { suggested, youPercent };
}
