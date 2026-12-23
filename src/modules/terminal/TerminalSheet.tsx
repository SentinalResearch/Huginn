/**
 * `terminal` module: the Terminal panel docked under the code (mockup: `#term`, class
 * `.sheet.term`), with Terminal, Tests and Problems tabs.
 *
 * - Terminal: the real shell (TerminalPanel.tsx), kept running while the panel is hidden.
 *   "New terminal" starts another shell beside the one in use (⌥-click: underneath); shells
 *   can be resized by their dividers and rearranged by dragging their titles (useShells.ts).
 *   Run file, Stop, Clear and the Mentor's reading go to the shell in use.
 * - Tests and Problems: what the `checks` module found (CheckPanes.tsx); a row opens its
 *   test or the problem's line.
 * - Icon actions: run file, run tests, new terminal (another shell), clear, close.
 * - After a failing test run, a "Mentor read this run: …" line from the Mentor model
 *   (useRunReading.ts), with "Ask →" to open the Mentor about it.
 *
 * - Top edge: drag to change the height, double-click to reset (ResizeEdge.tsx).
 *
 * The Code screen places it and owns whether it is open and how tall it is.
 */
import { PointerEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { PaneDropTarget, SplitView, trackPaneDrag } from "../ui_kit";
import type { ChecksState } from "../checks";
import type { ModelSettingsHandle } from "../model_settings";
import { shellName } from "./api";
import { ProblemsPane, TestsPane } from "./CheckPanes";
import { ResizeEdge } from "./ResizeEdge";
import { problemsTabCount, sessionLabel, TabCount, testsTabCount } from "./sheetText";
import { TerminalCommand, TerminalPanel } from "./TerminalPanel";
import { useRunReading } from "./useRunReading";
import { ShellsHandle, useShells } from "./useShells";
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

/** The SplitView name of the shells (keeps a dragged shell title off the editor's panes). */
const SHELL_VIEW = "terminal";

/** The macOS default shell, shown until Rust says which shell it starts. */
const DEFAULT_SHELL_NAME = "zsh";

/** The Terminal panel. Side effects: runs a shell; Run tests runs the project's tests. */
export function TerminalSheet(props: TerminalSheetProps) {
  const { cwd, startCommand, theme, open, onClose, command, checks, onAskMentor, onRunFile, models, tabSignal } = props;
  const { height, onResize, onResetHeight } = props;
  const [tab, setTab] = useState<Tab>("sh");
  const shells = useShells();
  // Clear presses per shell: a shell clears its screen when its own count goes up.
  const [clears, setClears] = useState<Record<string, number>>({});
  const routed = useRoutedCommand(command, shells.state.focusedId);
  const registerReader = useFocusedReader(props.onReader, shells.state.focusedId);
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
          <button
            className="tib"
            title="New terminal, beside this one · ⌥-click: underneath"
            aria-label="New terminal"
            onClick={(event) => {
              setTab("sh");
              shells.addShell(event.altKey ? "bottom" : "right");
            }}
          >
            <svg viewBox="0 0 16 16"><path d="M8 3.5v9M3.5 8h9" /></svg>
          </button>
          <button
            className="tib"
            title="Clear"
            aria-label="Clear"
            onClick={() => setClears((now) => ({ ...now, [shells.state.focusedId]: (now[shells.state.focusedId] ?? 0) + 1 }))}
          >
            <svg viewBox="0 0 16 16"><path d="M3.5 4.5h9M6 4.5V3h4v1.5M5 4.5l.5 8h5l.5-8" /></svg>
          </button>
          <i className="tsep" />
          <button className="tib" id="tClose" title="Close (⌘`)" aria-label="Close terminal" onClick={onClose}>
            <svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
          </button>
        </div>
      </div>
      <div className={`tpane tshell${tab === "sh" ? " on" : ""}`} data-t="sh" role="tabpanel">
        <ShellPanes
          shells={shells}
          shellName={shell}
          render={(id) => (
            <TerminalPanel
              cwd={cwd}
              startCommand={startCommand}
              theme={theme}
              command={routed?.shellId === id ? routed.command : null}
              clearSignal={clears[id]}
              onReader={(read) => registerReader(id, read)}
            />
          )}
        />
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

/**
 * The shells, laid out by ui_kit's SplitView. With more than one, each gets a small title
 * ("zsh 2  ×") that can be dragged onto another shell's side to rearrange them; the shell in
 * use has its title in ink. A press anywhere in a shell makes it the one in use.
 */
function ShellPanes(props: { shells: ShellsHandle; shellName: string; render: (id: string) => ReactNode }) {
  const { shells, shellName, render } = props;
  const [dropTarget, setDropTarget] = useState<PaneDropTarget | null>(null);
  const several = shells.ids.length > 1;
  const startDrag = (id: string, event: PointerEvent<HTMLDivElement>) =>
    trackPaneDrag(event.nativeEvent, SHELL_VIEW, {
      onHover: setDropTarget,
      onDrop: (target) => target && shells.moveShell(id, target.paneId, target.side),
      // Dropping a shell into another shell means nothing: only its sides.
      sidesFor: () => ["left", "right", "top", "bottom"],
    });
  return (
    <SplitView
      name={SHELL_VIEW}
      layout={shells.state.layout}
      onResize={shells.resizeShells}
      dropTarget={dropTarget}
      minPanePx={120}
      paneClassName={(id) => (several && id === shells.state.focusedId ? "tshellpane focused" : "tshellpane")}
      renderPane={(id) => (
        <div className="tshellbox" onPointerDownCapture={() => shells.focusShell(id)}>
          {several && (
            <div className="tshelltitle" title="Drag to move this terminal" onPointerDown={(event) => startDrag(id, event)}>
              <span>
                {shellName} {shells.numberOf(id)}
              </span>
              <button
                title="Close this terminal"
                aria-label={`Close terminal ${shells.numberOf(id)}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => shells.closeShell(id)}
              >
                ×
              </button>
            </div>
          )}
          {render(id)}
        </div>
      )}
    />
  );
}

/**
 * Sends each new command (Run file, Stop, cd) to the shell in use when it arrives, and keeps
 * it there: a shell focused later must not run an old command again.
 */
function useRoutedCommand(command: TerminalCommand | null, focusedId: string) {
  const [routed, setRouted] = useState<{ shellId: string; command: TerminalCommand } | null>(null);
  const focusedRef = useRef(focusedId);
  focusedRef.current = focusedId;
  useEffect(() => {
    if (command) setRouted({ shellId: focusedRef.current, command });
  }, [command]);
  return routed;
}

/**
 * Gives the Code screen one reader that always reads the shell in use, so the Mentor sees the
 * run the person is looking at. Returns the function each shell hands its own reader to
 * (TerminalPanel's `onReader`), or null when the shell goes.
 */
function useFocusedReader(onReader: TerminalSheetProps["onReader"], focusedId: string) {
  // Each shell's reader of its newest lines, by shell id.
  const readers = useRef(new Map<string, () => string[]>());
  const focusedRef = useRef(focusedId);
  focusedRef.current = focusedId;
  const read = useCallback(() => readers.current.get(focusedRef.current)?.() ?? [], []);
  useEffect(() => {
    onReader?.(read);
    return () => onReader?.(null);
  }, [onReader, read]);
  return useCallback((id: string, reader: (() => string[]) | null) => {
    if (reader) readers.current.set(id, reader);
    else readers.current.delete(id);
  }, []);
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
