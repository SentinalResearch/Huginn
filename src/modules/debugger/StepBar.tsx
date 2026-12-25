/**
 * `debugger` module: the bar above the code while stepping through it. The buttons are named by
 * what they do, and two lines say in plain words what just happened and what comes next:
 *
 *   [Next line] [Run on] [Into streak()] [Out of total()]            habits.py  [Explain this] [Stop]
 *   Just now   `count` went from `0` to `1`.
 *   Next       Take the next item of `days` and call it `day`. When there are none left, the loop ends.
 *
 * "Into" and "Out" are there only when they lead somewhere. The same bar offers to install
 * debugpy, and says why a file can't be stepped through. Keys: F10, F5, F11, ⇧F11, ⇧F5, as in
 * other editors; Enter or Space also presses Next line, which has the keyboard from the first pause.
 */
import { useEffect, useRef, useState } from "react";
import type { Step } from "./session";
import type { DebuggerHandle } from "./useDebugger";
import { questionAbout, whatErrorMeans } from "./words";

/** Which key does what while a program is stepped through. */
const STEP_KEYS: Record<string, Step | "stop"> = { F10: "next", F5: "continue", F11: "stepIn", "⇧F11": "stepOut", "⇧F5": "stop" };

/** How long a step may take before the bar says the program is busy (ms); most take under 100. */
const BUSY_AFTER_MS = 400;

/** Props for StepBar. */
export interface StepBarProps {
  debugger: DebuggerHandle;
  /** "Explain this": puts a question about this moment in the Mentor's box, for the person to send. */
  onAsk: (question: string) => void;
}

/** The step bar, or nothing while no program is stepped through. */
export function StepBar({ debugger: handle, onAsk }: StepBarProps) {
  const { phase, pause } = handle;
  useStepKeys(handle);
  if (phase.name === "off") return null;
  const stepping = phase.name === "paused" || phase.name === "running";
  return (
    <div className="stepbar" role="toolbar" aria-label="Step through the code">
      <div className="sb-row">
        {stepping ? <StepButtons handle={handle} /> : <span className={`sb-say${phase.name === "problem" ? " bad" : ""}`}><Words text={sayingFor(handle)} /></span>}
        <span className="sp" />
        {stepping && pause && <span className="sb-place">{pause.path.split("/").pop()} · line {pause.line}</span>}
        {pause && (stepping || phase.name === "ended") && (
          <button className="btn sm" title="Writes a question for the Mentor, with this line and its values. You send it." onClick={() => onAsk(questionAbout(pause, handle.nextLine?.code ?? ""))}>
            Explain this
          </button>
        )}
        <EndButtons handle={handle} />
      </div>
      {stepping && <Story handle={handle} />}
    </div>
  );
}

/** The ways to go on. Next line never moves, so it can be pressed again and again. */
function StepButtons({ handle }: { handle: DebuggerHandle }) {
  const { phase, pause, nextLine, step } = handle;
  const canStep = phase.name === "paused";
  const nextRef = useRef<HTMLButtonElement>(null);
  // This first appears at the first pause, and takes the keyboard then, so Enter steps. Not again
  // later: the person may be typing in the Terminal by then.
  useEffect(() => nextRef.current?.focus(), []);

  // aria-disabled, not disabled: a disabled button would lose the keyboard at every step.
  const button = (kind: Step, label: string, title: string, main = false) => (
    <button key={kind} ref={kind === "next" ? nextRef : undefined} className={`btn sm${main ? " pri" : ""}`} title={title} aria-disabled={!canStep} onClick={() => step(kind)}>
      {label}
    </button>
  );
  if (pause?.error) return button("continue", "Finish", "Let the program end with this error (F5)", true);
  // Back in the middle of a line, its function is done: there is nothing left to go into.
  const into = pause?.midLine ? [] : (nextLine?.goes_into ?? []);
  return (
    <>
      {button("next", "Next line", "Run this line and pause on the next one (F10, or Enter)", true)}
      {button("continue", "Run on", "Run to your next dot, or to the end (F5)")}
      {into.length > 0 && button("stepIn", `Into ${into[0]}()`, "Go inside the function this line calls, and watch it work (F11)")}
      {pause?.functionName && button("stepOut", `Out of ${pause.functionName}`, "Finish this function and pause where it was called (⇧F11)")}
    </>
  );
}

/** The two lines of words: what just happened and what comes next, or the error and what it means. */
function Story({ handle }: { handle: DebuggerHandle }) {
  const { phase, pause, nextLine } = handle;
  const busy = useIsBusy(phase.name === "running");
  if (!pause) return null;
  const lines: [string, string][] = pause.error
    ? [["Error", pause.error], ["Meaning", whatErrorMeans(pause.error)]]
    : [["Just now", pause.just || "Paused before the first line. Press Next line, or Enter, to run it."], ["Next", pause.midLine ? "Finish this line, using what the function gave back." : (nextLine?.says ?? `Line ${pause.line}.`)]];
  if (busy) lines[1] = ["Running", "Your program is working. If it asks for something, answer in the Terminal."];
  return (
    <dl className={`sb-story${pause.error ? " bad" : ""}`} aria-live="polite">
      {lines.map(([label, text]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd title={text.replace(/`/g, "")}><Words text={text} /></dd>
        </div>
      ))}
    </dl>
  );
}

/** A sentence, with its `backticks` drawn as code. */
function Words({ text }: { text: string }) {
  // Splitting on the marks leaves the code at the odd places.
  return <>{text.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}</>;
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
  if (phase.name === "ended" && !handle.pause) {
    return (
      <>
        <button className="btn sm pri" onClick={handle.startAtTop}>Start at the first line</button>
        <button className="btn sm" onClick={dismiss}>Done</button>
      </>
    );
  }
  if (phase.name === "ended" || phase.name === "problem") return <button className="btn sm" onClick={dismiss}>Done</button>;
  if (phase.name === "installing") return null;
  return <button className="btn sm" title="End the program (⇧F5)" onClick={stop}>Stop</button>;
}

/** The bar's words while there is nothing to step. */
function sayingFor({ phase, pause }: DebuggerHandle): string {
  switch (phase.name) {
    case "needs-debugpy":
      return "To step through your code, Huginn needs debugpy: a free tool of about 3 MB. It goes in Huginn's own folder, not in your project.";
    case "installing":
      return phase.line ? `Installing debugpy… ${phase.line}` : "Installing debugpy…";
    case "starting":
      return "Starting your program…";
    case "problem":
      return phase.text;
    case "ended":
      if (!pause) return "Your program ended before it reached a dot.";
      return phase.failed && pause.error ? `Your program ended with ${pause.error}. The values are the last it had.` : "Your program has ended. The values are the last it had.";
    default:
      return "";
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

/** STEP_KEYS while a program is stepped through. Side effect: a window key listener. */
function useStepKeys(handle: DebuggerHandle) {
  const latest = useRef(handle);
  latest.current = handle;
  const active = handle.phase.name === "paused" || handle.phase.name === "running";
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const wanted = STEP_KEYS[`${event.shiftKey ? "⇧" : ""}${event.key}`];
      if (!wanted) return;
      event.preventDefault();
      event.stopPropagation(); // Before Monaco, which has its own use for F-keys.
      if (wanted === "stop") latest.current.stop();
      else latest.current.step(wanted);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);
}
