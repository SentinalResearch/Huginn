/**
 * `setup_check` module: a React hook that types setup.py in, one line after another.
 *
 * Each line types itself, then its note says "Checking…" for a moment before it shows what was
 * found, then the next line starts. When a typed line grows (a fix was accepted) only the new
 * part types. Under prefers-reduced-motion everything is there at once. Side effect: a timer
 * while something is still typing.
 */
import { useEffect, useRef, useState } from "react";
import type { CodeLine } from "./journeyTypes";

/** One tick of typing, and how long a line "checks itself", in ms. */
const TICK_MS = 28;
const SETTLE_MS = 700;

/** What has been typed so far. */
export interface Typing {
  /** The lines on screen, with the part typed and whether the line is done and settled. */
  shown: { line: CodeLine; text: string; typed: boolean; settled: boolean }[];
  /** True when nothing is typing. */
  idle: boolean;
  settled: (id: string) => boolean;
}

/** Types `lines` in, in order, while `active`. */
export function useTypewriter(lines: CodeLine[], active: boolean): Typing {
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const typed = useRef(new Map<string, number>());
  const doneAt = useRef(new Map<string, number>());
  const [, redraw] = useState(0);

  const length = (line: CodeLine) => Math.min(typed.current.get(line.id) ?? 0, line.code.length);
  const isTyped = (line: CodeLine) => still || (typed.current.has(line.id) && length(line) >= line.code.length);
  const isSettled = (line: CodeLine) => {
    const done = doneAt.current.get(line.id);
    return still || (done !== undefined && Date.now() - done >= (line.note ? SETTLE_MS : 0));
  };
  const next = lines.find((line) => !isTyped(line) || !isSettled(line));

  // The timer's newest view of the lines, so it need not restart on every render.
  const step = useRef(() => undefined as void);
  step.current = () => {
    if (next && !isTyped(next)) {
      const now = Math.min(next.code.length, length(next) + 1);
      typed.current.set(next.id, now);
      if (now >= next.code.length && !doneAt.current.has(next.id)) doneAt.current.set(next.id, Date.now());
    }
    redraw((count) => count + 1);
  };
  const busy = active && next !== undefined;
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => step.current(), TICK_MS);
    return () => clearInterval(timer);
  }, [busy]);

  const shown = lines
    .filter((line) => still || typed.current.has(line.id) || line === next)
    .map((line) => ({ line, text: still ? line.code : line.code.slice(0, length(line)), typed: isTyped(line), settled: isTyped(line) && isSettled(line) }));
  return { shown, idle: !next, settled: (id) => shown.some((each) => each.line.id === id && each.settled) };
}
