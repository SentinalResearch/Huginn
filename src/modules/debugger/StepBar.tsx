/**
 * `debugger` module: the bar above the code while stepping through it. Says where the program is
 * and holds the buttons, named by what they do rather than by a debugger's words:
 *
 *   main.py › streak()   [Next line] [Into the function] [Out] [Run on]            [Stop]
 *
 * It is there only while stepping. The same bar offers to install debugpy and says why a file
 * can't be stepped through. Keys: F10, F11, ⇧F11, F5, ⇧F5, as in other editors; Enter or Space
 * also presses Next line, which has the keyboard from the first pause.
 */
import { useEffect, useRef, useState } from "react";
import type { Step } from "./session";
import type { DebuggerHandle } from "./useDebugger";

/** The buttons that go on from a pause, in the order they are used most. */
const STEPS: { step: Step; label: string; keys: string; title: string }[] = [
  { step: "next", label: "Next line", keys: "F10", title: "Run this line and pause on the next one" },
  { step: "stepIn", label: "Into the function", keys: "F11", title: "Go inside the function this line calls, if it is one of yours" },
  { step: "stepOut", label: "Out", keys: "⇧F11", title: "Finish this function and pause where it was called" },
  { step: "continue", label: "Run on", keys: "F5", title: "Run to the end without pausing" },
];

/** How long a step may take before the bar says the program is busy (ms); most take under 100. */
const BUSY_AFTER_MS = 400;

/** The step bar, or nothing while no program is stepped through. */
export function StepBar({ debugger: handle }: { debugger: DebuggerHandle }) {
  const { phase, pause } = handle;
  const nextRef = useRef<HTMLButtonElement>(null);
  const busy = useIsBusy(phase.name === "running");
  useStepKeys(handle);

  // The first pause gives Next line the keyboard, so Enter steps. Only then: later the person
  // may be typing in the Terminal, and taking the keyboard from them would be rude.
  const waiting = phase.name === "starting";
  const wasWaiting = useRef(false);
  useEffect(() => {
    if (phase.name === "paused" && wasWaiting.current) nextRef.current?.focus();
    wasWaiting.current = waiting || (wasWaiting.current && phase.name !== "paused");
  }, [phase.name, waiting]);

  if (phase.name === "off") return null;
  const canStep = phase.name === "paused";
  const steppable = canStep || phase.name === "running";
  return (
    <div className="stepbar" role="toolbar" aria-label="Step through the code">
      <span className={`sb-say${pause?.error || phase.name === "problem" ? " bad" : ""}`} aria-live="polite">{sayingFor(handle, busy)}</span>
      {steppable && STEPS.map(({ step, label, keys, title }) => (
        // aria-disabled, not disabled: a disabled button would lose the keyboard at every step.
        <button key={step} ref={step === "next" ? nextRef : undefined} className="btn sm" title={`${title} (${keys})`} aria-disabled={!canStep} onClick={() => handle.step(step)}>
          {pause?.error && step === "continue" ? "Finish" : label}
        </button>
      )).filter((_, i) => !pause?.error || i === STEPS.length - 1)}
      <span className="sp" />
      <EndButtons handle={handle} />
    </div>
  );
}

/** What stands at the right end: Stop, or what fits the end, a problem, or a missing debugpy. */
function EndButtons({ handle }: { handle: DebuggerHandle }) {
  const { phase, install, dismiss, stop } = handle;
  if (phase.name === "needs-debugpy") {
    return (
      <>
        <button className="btn sm pri" onClick={install}>Install</button>
        <button className="btn sm ghost" onClick={dismiss}>Not now</button>
      </>
    );
  }
  if (phase.name === "ended" || phase.name === "problem") return <button className="btn sm" onClick={dismiss}>Done</button>;
  if (phase.name === "installing") return null;
  return <button className="btn sm" title="End the program (⇧F5)" onClick={stop}>Stop</button>;
}

/** The bar's words. */
function sayingFor({ phase, pause }: DebuggerHandle, busy: boolean): string {
  switch (phase.name) {
    case "needs-debugpy":
      return "Stepping needs debugpy, a free tool of about 3 MB. It goes in Huginn's own folder, not in your project.";
    case "installing":
      return phase.line ? `Installing debugpy… ${phase.line}` : "Installing debugpy…";
    case "starting":
      return "Starting your program…";
    case "problem":
      return phase.text;
    case "ended":
      return phase.failed ? "Your program ended with an error." : "Your program has ended.";
    default:
      if (busy) return "Running… If it asks for something, answer in the Terminal.";
      if (pause?.error) return pause.error;
      return pause ? `${pause.path.split("/").pop()}${pause.functionName ? ` › ${pause.functionName}` : ""} · about to run line ${pause.line}` : "";
  }
}

/** True once `running` has lasted BUSY_AFTER_MS. */
function useIsBusy(running: boolean): boolean {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setBusy(false);
    if (!running) return;
    const timer = setTimeout(() => setBusy(true), BUSY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [running]);
  return busy;
}

/** F10, F11, ⇧F11, F5 and ⇧F5 while a program is stepped through. Side effect: a window key listener. */
function useStepKeys(handle: DebuggerHandle) {
  const latest = useRef(handle);
  latest.current = handle;
  const active = handle.phase.name === "paused" || handle.phase.name === "running";
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const keys = `${event.shiftKey ? "⇧" : ""}${event.key}`;
      const step = STEPS.find((candidate) => candidate.keys === keys)?.step;
      if (!step && keys !== "⇧F5") return;
      event.preventDefault();
      event.stopPropagation(); // Before Monaco, which has its own use for F-keys.
      if (step) latest.current.step(step);
      else latest.current.stop();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);
}
