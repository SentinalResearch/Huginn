/**
 * `sessions` module: logs a work session while a project is open and the app is in front.
 *
 * Tells the session store "still working" when the project opens, then once a minute while the
 * window has focus. The store joins these into sessions and starts a new one after a long gap,
 * so time away (app closed, Mac asleep, another app in front) is not counted.
 */
import { useEffect } from "react";
import { touchSession } from "./api";

/** How often to say "still working". */
const TOUCH_EVERY_MS = 60_000;

/** Logs work on `root` (null: no project open). Use once, in App.tsx. Side effect: database writes. */
export function useWorkSession(root: string | null): void {
  useEffect(() => {
    if (!root) return;
    const touch = () => {
      if (document.hasFocus()) touchSession(root).catch(() => undefined);
    };
    touchSession(root).catch(() => undefined);
    const timer = setInterval(touch, TOUCH_EVERY_MS);
    window.addEventListener("focus", touch);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", touch);
    };
  }, [root]);
}
