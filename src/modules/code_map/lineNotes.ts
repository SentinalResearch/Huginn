/**
 * `code_map` module: the Mentor's line notes for one function, read from its answer and
 * cached, so each version of a function is explained once.
 *
 * The prompt is `lineNotesPrompt` in the prompts module. The cache key is the function's file,
 * name and exact text plus the prompt version, so editing the function (or changing the prompt)
 * asks again, and coming back to an unchanged function costs nothing. The cache lives in the
 * app's localStorage, never in the project; the functions take a `Storage` so tests can pass a
 * fake one. Pure apart from that; tested in lineNotes.test.ts.
 */
import { CODE_MAP_PROMPTS_VERSION } from "../prompts";
import type { MapFunction } from "./types";

/** localStorage key of the cache. */
const STORAGE_KEY = "huginn.lineNotes.v1";
/** Most functions kept in the cache; the oldest go first. A few hundred notes are tiny. */
const MAX_CACHED = 300;
/** Longest note kept, so a rambling model cannot break the layout. */
const MAX_NOTE_CHARS = 200;

/** A function explained: one sentence, and a note per file line (only lines worth one). */
export interface LineNotes {
  summary: string;
  /** File line number (1-based) → note. */
  notes: Record<number, string>;
}

/**
 * The cache key of a function's notes. A short hash keeps keys small; two different versions
 * colliding would only show stale notes, never break anything.
 */
export function notesKey(fn: MapFunction): string {
  return `${CODE_MAP_PROMPTS_VERSION}:${fn.file}:${fn.qualname}:${fn.line}:${hash(fn.source)}`;
}

/** FNV-1a, 32 bits: a tiny, well-known string hash, plenty to tell versions of one function apart. */
function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(16);
}

/**
 * Reads the notes out of the Mentor's answer. Accepts `notes` as a list of {line, note} or as
 * an object {"17": "..."}, because small models mix the two up. Notes for lines outside the
 * function are dropped. Returns null when the answer holds neither a summary nor any note.
 */
export function parseLineNotes(answer: string, fn: MapFunction): LineNotes | null {
  const json = jsonObjectIn(answer);
  if (!json) return null;
  const summary = typeof json.summary === "string" ? json.summary.trim() : "";
  const notes: Record<number, string> = {};
  for (const [line, note] of noteEntries(json.notes)) {
    if (line >= fn.line && line <= fn.endLine && note) notes[line] = note.slice(0, MAX_NOTE_CHARS);
  }
  if (!summary && Object.keys(notes).length === 0) return null;
  return { summary, notes };
}

/** The (line, note) pairs of either accepted `notes` shape. */
function noteEntries(value: unknown): [number, string][] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is { line: unknown; note: unknown } => !!item && typeof item === "object")
      .map((item) => [Number(item.line), typeof item.note === "string" ? item.note.trim() : ""]);
  }
  if (value && typeof value === "object") {
    return Object.entries(value).map(([line, note]) => [Number(line), typeof note === "string" ? note.trim() : ""]);
  }
  return [];
}

/**
 * The JSON object in a model's answer: from the first "{" to the last "}", because small
 * models wrap JSON in ``` fences or add a sentence. Thinking (<think>…</think>) is removed
 * first, since it may hold braces of its own. Null when nothing parses.
 */
function jsonObjectIn(answer: string): Record<string, unknown> | null {
  const text = answer.replace(/<think>[\s\S]*?<\/think>/g, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Reads the whole cache: key → notes, oldest first. Broken storage reads as empty. */
function readCache(storage: Storage): [string, LineNotes][] {
  try {
    const value: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(value) ? (value as [string, LineNotes][]) : [];
  } catch {
    return [];
  }
}

/** The cached notes of `fn` as it is now, or null. */
export function cachedNotes(storage: Storage, fn: MapFunction): LineNotes | null {
  const key = notesKey(fn);
  return readCache(storage).find(([cached]) => cached === key)?.[1] ?? null;
}

/** Remembers the notes of `fn`. Side effect: writes localStorage, dropping the oldest past MAX_CACHED. */
export function cacheNotes(storage: Storage, fn: MapFunction, notes: LineNotes) {
  const key = notesKey(fn);
  const kept = readCache(storage).filter(([cached]) => cached !== key);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify([...kept, [key, notes]].slice(-MAX_CACHED)));
  } catch {
    // Storage full: the notes still show now, they are just asked for again next time.
  }
}
