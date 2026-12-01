/**
 * `setup_check` module: the setup journey's keys. ⏎ continues (or chooses, or starts), Tab
 * accepts, ↑↓ move in a list, ⌘⏎ runs the Mentor line, ⌥/ explains.
 *
 * A focused button or link keeps its own Enter, so the keyboard can reach everything; Tab moves
 * the focus as usual when nothing is offered. Held-down keys are ignored: one long press must
 * not skip through stops or start a download. Side effect: one window listener while `active`.
 */
import { useEffect, useRef } from "react";
import type { Journey } from "./useJourney";

/** Listens while `active`; `onDone` is what ⏎ does on the finish card. */
export function useJourneyKeys(journey: Journey, active: boolean, onDone: () => void) {
  const handle = useRef<(event: KeyboardEvent) => boolean>(() => false);
  handle.current = (event) => {
    const onControl = event.target instanceof Element && event.target.closest("button,a,input,select,textarea") !== null;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) return journey.askReady ? (void journey.ask(), true) : false;
    if (event.altKey && (event.code === "Slash" || event.key === "/" || event.key === "÷")) return journey.tabLine?.tab?.kind === "print" ? (journey.explain(), true) : false;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
    if (event.key === "Enter" && !onControl) {
      if (journey.finished) onDone();
      else if (journey.openList) void journey.choose(journey.selected);
      else journey.advance();
      return true;
    }
    if (journey.finished) return false;
    if (event.key === "Tab" && journey.tabLine && !journey.openList) return journey.accept(journey.tabLine), true;
    if (journey.openList && event.key === "ArrowUp") return journey.moveList(-1), true;
    if (journey.openList && event.key === "ArrowDown") return journey.moveList(1), true;
    return false;
  };
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (!event.repeat && handle.current(event)) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
}
