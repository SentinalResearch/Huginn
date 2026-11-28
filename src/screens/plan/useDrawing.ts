/**
 * Plan screen: a React hook that runs the drawing steps from drawSchedule.ts with timers.
 *
 * Like the mockup's `later()`, every pending step is cancelled when a new drawing starts or the
 * screen goes away. With "reduce motion" on, the whole drawing appears at once.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Plan } from "../../modules/project_space";
import { DrawState, EMPTY_DRAW, applyStep, fullDraw, planDraw } from "./drawSchedule";

/** What the hook returns. */
export interface Drawing {
  state: DrawState;
  /** Animates `next`, keeping unchanged parts of `previous` on screen. `onNote` fires when the chat note is due. */
  draw: (previous: Plan | null, next: Plan, onNote: () => void) => void;
  /** Shows a plan fully drawn (or nothing for null), with no animation. */
  show: (plan: Plan | null) => void;
}

/** True when the person asked macOS to reduce motion. */
function reduceMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Holds the drawing state and its timers. */
export function useDrawing(): Drawing {
  const [state, setState] = useState<DrawState>(EMPTY_DRAW);
  const timers = useRef<number[]>([]);

  const cancel = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
  }, []);

  const show = useCallback(
    (plan: Plan | null) => {
      cancel();
      setState(plan ? fullDraw(plan) : EMPTY_DRAW);
    },
    [cancel],
  );

  const draw = useCallback(
    (previous: Plan | null, next: Plan, onNote: () => void) => {
      cancel();
      const { start, steps } = planDraw(previous, next);
      if (reduceMotion()) {
        setState(steps.reduce(applyStep, start));
        onNote();
        return;
      }
      setState(start);
      for (const step of steps) {
        const timer = window.setTimeout(() => {
          if (step.kind === "note") onNote();
          setState((current) => applyStep(current, step));
        }, step.at);
        timers.current.push(timer);
      }
    },
    [cancel],
  );

  useEffect(() => cancel, [cancel]);

  return { state, draw, show };
}
