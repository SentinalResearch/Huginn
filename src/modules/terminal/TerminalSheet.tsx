/**
 * `terminal` module: the Terminal panel docked under the code (mockup: `#term`, class
 * `.sheet.term`), with Terminal, Tests and Problems tabs.
 *
 * - Terminal: the real shell (TerminalPanel.tsx), kept running while the panel is hidden.
 * - Tests and Problems: what the `checks` module found (CheckPanes.tsx); a row opens its
 *   test or the problem's line.
 * - Icon actions: run file, run tests, new terminal (a fresh shell), clear, close.
 * - After a failing test run, a "Mentor read this run: …" line from the Mentor model
 *   (useRunReading.ts), with "Ask →" to open the Mentor about it.
 *
 * - Top edge: drag to change the height, double-click to reset (ResizeEdge.tsx).
 *
 * The Code screen places it and owns whether it is open and how tall it is.
 */
import { useEffect, useState } from "react";
import type { ChecksState } from "../checks";
import type { ModelSettingsHandle } from "../model_settings";
import { shellName } from "./api";
import { ProblemsPane, TestsPane } from "./CheckPanes";
import { ResizeEdge } from "./ResizeEdge";
import { problemsTabCount, sessionLabel, TabCount, testsTabCount } from "./sheetText";
import { TerminalCommand, TerminalPanel } from "./TerminalPanel";
import { useRunReading } from "./useRunReading";
import "./terminalSheet.css";

/** What the panel needs from the Code screen. */
export interface TerminalSheetProps {
  /** Folder the shell starts in. */
  cwd: string;
  /** Typed first in each new shell, e.g. `source .venv/bin/activate` (see TerminalPanel). */
  startCommand?: string | null;
  theme: "light" | "dark";
  /** Whether the panel is showing (the shell keeps running while hidden). */
  open: boolean;
  onClose: () => void;
  /** The latest command to type into the shell (Run file, Stop). */
  command: TerminalCommand | null;
  /** Test and problem results for the Tests and Problems tabs. */
  checks: ChecksState;
  /** "Ask →" on the "Mentor read this run" line: opens the Mentor about this run. */
  onAskMentor: () => void;
  /** Optional: the run file button. When missing (nothing runnable open), the button is disabled. */
  onRunFile?: () => void;
  /** Optional: for the "Mentor read this run" line. Without it the line never shows. */
  models?: ModelSettingsHandle;
  /** Optional: a new `id` switches to `tab` (for example the header's tests button opens Tests). */
  tabSignal?: { tab: "terminal" | "tests" | "problems"; id: number };
  /** Optional: a click on a test row opens that test (`file` relative to the project). */
  onOpenTest?: (file: string, name: string) => void;
  /** Optional: a click on a problem row opens its file at `line` (`file` relative to the project). */
  onOpenProblem?: (file: string, line: number) => void;
  /** Optional: the panel's height in px, for dragging its top edge. Without it there is no edge. */
  height?: number;
  /** Optional: a drag on the top edge asks for this height in px (the caller keeps it in range). */
  onResize?: (height: number) => void;
  /** Optional: a double-click on the top edge asks for the normal height. */
  onResetHeight?: () => void;
  /**
   * Optional: types `text` into the shell and runs it. Used by "Install pytest and Ruff" in the
   * Tests and Problems tabs; without it that button does not show.
   */
  onRunCommand?: (text: string) => void;
  /** Optional: receives a reader of the shell's newest lines (see TerminalPanel's `onReader`). */
  onReader?: (read: (() => string[]) | null) => void;
}

/** The three tabs, by the mockup's `data-t` names. */
type Tab = "sh" | "tests" | "probs";

/** The tab names callers use in `tabSignal`, as the mockup's `data-t` names. */
const TAB_FOR_SIGNAL: Record<"terminal" | "tests" | "problems", Tab> = { terminal: "sh", tests: "tests", problems: "probs" };

/** The macOS default shell, shown until Rust says which shell it starts. */
const DEFAULT_SHELL_NAME = "zsh";

/** The Terminal panel. Side effects: runs a shell; Run tests runs the project's tests. */
export function TerminalSheet(props: TerminalSheetProps) {
  const { cwd, startCommand, theme, open, onClose, command, checks, onAskMentor, onRunFile, models, tabSignal } = props;
  const { height, onResize, onResetHeight } = props;
  const [tab, setTab] = useState<Tab>("sh");
  // A new key gives TerminalPanel a fresh mount: the old shell stops and a new one starts.
  const [sessionKey, setSessionKey] = useState(0);
  const [clearSignal, setClearSignal] = useState(0);
  const shell = useShellName();
  const reading = useRunReading(checks.tests, models);

  // A new signal id picks that tab; the same id again (a re-render) changes nothing.
  useEffect(() => {
    if (tabSignal) setTab(TAB_FOR_SIGNAL[tabSignal.tab]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabSignal?.id]);

  const runTests = () => {
    setTab("tests");
    checks.runTests();
  };
  const runFile = () => {
    setTab("sh"); // The output appears in the shell.
    onRunFile?.();
  };
  // The install runs in the shell, in plain sight, so the person sees what it does.
  const install = props.onRunCommand && ((text: string) => {
    setTab("sh");
    props.onRunCommand?.(text);
  });

  return (
    <section className={`sheet term${open ? " on" : ""}`} id="term" aria-label="Terminal" aria-hidden={!open}>
      {height !== undefined && onResize && (
        <ResizeEdge height={height} onResize={onResize} onReset={() => onResetHeight?.()} />
      )}
      <div className="th">
        <span className="ttabs" id="ttabs" role="tablist">
          <TabButton tab="sh" current={tab} onPick={setTab} label="Terminal" count={null} />
          <TabButton tab="tests" current={tab} onPick={setTab} label="Tests" count={testsTabCount(checks.tests)} />
          <TabButton tab="probs" current={tab} onPick={setTab} label="Problems" count={problemsTabCount(checks.problems)} />
        </span>
        <span className="tsess">{sessionLabel(shell, checks.environment)}</span>
        <div className="r">
          <button className="tib" title="Run file (⌘R)" aria-label="Run file" disabled={!onRunFile} onClick={runFile}>
            <svg viewBox="0 0 16 16"><path d="M5 3.5v9l7-4.5z" /></svg>
          </button>
          <button className="tib" title="Run tests (⌘U)" aria-label="Run tests" disabled={checks.running} onClick={runTests}>
            <svg viewBox="0 0 16 16"><path d="M6 2.5h4M7 2.5v4l-3.5 6a1 1 0 0 0 .9 1.5h7.2a1 1 0 0 0 .9-1.5L9 6.5v-4" /></svg>
          </button>
          <button className="tib" title="New terminal" aria-label="New terminal" onClick={() => { setTab("sh"); setSessionKey((n) => n + 1); }}>
            <svg viewBox="0 0 16 16"><path d="M8 3.5v9M3.5 8h9" /></svg>
          </button>
          <button className="tib" title="Clear" aria-label="Clear" onClick={() => setClearSignal((n) => n + 1)}>
            <svg viewBox="0 0 16 16"><path d="M3.5 4.5h9M6 4.5V3h4v1.5M5 4.5l.5 8h5l.5-8" /></svg>
          </button>
          <i className="tsep" />
          <button className="tib" id="tClose" title="Close (⌘`)" aria-label="Close terminal" onClick={onClose}>
            <svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
          </button>
        </div>
      </div>
      <div className={`tpane tshell${tab === "sh" ? " on" : ""}`} data-t="sh" role="tabpanel">
        <TerminalPanel key={sessionKey} cwd={cwd} startCommand={startCommand} theme={theme} command={command} clearSignal={clearSignal} onReader={props.onReader} />
      </div>
      <div className={`tpane${tab === "tests" ? " on" : ""}`} data-t="tests" role="tabpanel">
        <TestsPane checks={checks} onRunTests={runTests} onOpen={props.onOpenTest} onInstall={install} />
      </div>
      <div className={`tpane${tab === "probs" ? " on" : ""}`} data-t="probs" role="tabpanel">
        <ProblemsPane checks={checks} onOpen={props.onOpenProblem} onInstall={install} />
      </div>
      {reading && (
        <div className="seen">
          <span className="nd" />
          <span className="stext">Mentor read this run: {reading}</span>
          <button id="toMentor" onClick={onAskMentor}>Ask →</button>
        </div>
      )}
    </section>
  );
}

/** One tab button, with its count when there is one (red when it is bad news). */
function TabButton(props: { tab: Tab; current: Tab; onPick: (tab: Tab) => void; label: string; count: TabCount | null }) {
  const { tab, current, onPick, label, count } = props;
  return (
    <button className={tab === current ? "on" : undefined} data-t={tab} role="tab" aria-selected={tab === current} onClick={() => onPick(tab)}>
      {label}
      {count && <em className={count.bad ? "bad" : undefined}>{count.text}</em>}
    </button>
  );
}

/** The shell's name from Rust ("zsh"), asked once. */
function useShellName(): string {
  const [name, setName] = useState(DEFAULT_SHELL_NAME);
  useEffect(() => {
    shellName()
      .then(setName)
      .catch(() => undefined); // Keep the default; it is only a label.
  }, []);
  return name;
}
