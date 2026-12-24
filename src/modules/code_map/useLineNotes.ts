/**
 * `code_map` module: a React hook that gets the Mentor's line notes for the picked function,
 * on demand and cached.
 *
 * "On demand": only the function the person is looking at is explained, and only once they
 * stay on it for a moment (`ASK_DELAY_MS`), so clicking through the map does not queue up
 * model calls. "Cached": answers are kept in localStorage by function version (lineNotes.ts);
 * an unchanged function never asks twice. One question runs at a time; picking another
 * function meanwhile lets the first finish (its notes are cached) and then asks for the new one.
 *
 * The model call is passed in (`ask`), so this module never imports model_settings; the Map
 * screen connects the two.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { lineNotesPrompt } from "../prompts";
import type { PromptMessage } from "../prompts";
import { LineNotes, cacheNotes, cachedNotes, notesKey, parseLineNotes } from "./lineNotes";
import type { LineFailure } from "./testStatus";
import type { MapFunction } from "./types";

/** Wait this long on a function before asking, so passing clicks cost nothing. */
const ASK_DELAY_MS = 600;

/** Where the notes of the picked function are. */
export type NotesState =
  | { state: "idle" }
  | { state: "asking" }
  | { state: "done"; notes: LineNotes }
  | { state: "failed"; error: string }
  | { state: "no-model" }
  /** `askFirst` was given: nothing is sent until `retry` is called from a button. */
  | { state: "ask-first" };

/**
 * The line notes of `fn`.
 *
 * @param ask Sends messages to the Mentor model and resolves with its text; null when no
 *   Mentor model is chosen (the state is then "no-model").
 * @param fn The picked function, or null.
 * @param failures Where its tests fail, told to the model so its notes can mention it.
 * @param enabled Ask only while true (the Map screen is showing).
 * @param askFirst True when the Mentor model is in the cloud: ask only when `retry` is called.
 * @returns The state, and `retry` to ask again after a failure.
 */
export function useLineNotes(
  ask: ((messages: PromptMessage[]) => Promise<string>) | null,
  fn: MapFunction | null,
  failures: LineFailure[],
  enabled: boolean,
  askFirst: boolean,
): { notes: NotesState; retry: () => void } {
  const [, setVersion] = useState(0);
  const redraw = useCallback(() => setVersion((v) => v + 1), []);
  // Answers that failed or are running, by notes key. Done answers live in the cache.
  const pending = useRef(new Map<string, NotesState>());
  const busy = useRef(false);
  const latest = useRef({ ask, fn, failures });
  latest.current = { ask, fn, failures };
  const key = fn ? notesKey(fn) : null;

  const askNow = useCallback(async () => {
    const { ask: send, fn: target, failures: fails } = latest.current;
    if (!send || !target || busy.current || cachedNotes(localStorage, target)) return;
    const targetKey = notesKey(target);
    busy.current = true;
    pending.current.set(targetKey, { state: "asking" });
    redraw();
    try {
      const failureLines = fails.map((f) => `line ${f.line}: ${f.reason} (${f.test})`);
      const answer = await send(lineNotesPrompt({ file: target.file, source: target.source, firstLine: target.line, failures: failureLines }));
      const notes = parseLineNotes(answer, target);
      if (notes) {
        cacheNotes(localStorage, target, notes);
        pending.current.delete(targetKey);
      } else {
        pending.current.set(targetKey, { state: "failed", error: "The Mentor's answer had no notes in it." });
      }
    } catch (error) {
      pending.current.set(targetKey, { state: "failed", error: String(error) });
    } finally {
      busy.current = false;
      redraw();
    }
  }, [redraw]);

  // Ask after a short stay on a function. Re-runs after each answer (redraw), so a function
  // picked while another was being explained is asked for next.
  const waiting = key ? pending.current.get(key) : undefined;
  useEffect(() => {
    if (askFirst || !enabled || !key || !ask || waiting || busy.current) return;
    if (fn && cachedNotes(localStorage, fn)) return;
    const timer = window.setTimeout(askNow, ASK_DELAY_MS);
    return () => window.clearTimeout(timer);
  });

  const retry = useCallback(() => {
    if (key) pending.current.delete(key);
    redraw();
    if (askFirst) void askNow();
  }, [key, redraw, askFirst, askNow]);

  if (!ask) return { notes: { state: "no-model" }, retry };
  if (!fn || !key) return { notes: { state: "idle" }, retry };
  const cached = cachedNotes(localStorage, fn);
  if (cached) return { notes: { state: "done", notes: cached }, retry };
  return { notes: waiting ?? { state: askFirst ? "ask-first" : "idle" }, retry };
}
