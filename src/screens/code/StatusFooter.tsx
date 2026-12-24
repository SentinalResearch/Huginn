/**
 * Code screen: the thin bar along the bottom of the window (mockup `footer.sbar#sbar`):
 *
 *   [Files] [Terminal 1 failed] ⎇ main 3        ▰▰▱ Check in a habit   Ln 16, Col 17   Python 3.12 (.venv)   Build   [⛶]
 *
 * It holds what you glance at or need now and then, so the header keeps only what you reach for
 * while coding: pages, search, Run, the Mentor. Shown only on the Code screen (`.sbar.on`).
 * Display only: CodeScreen passes everything in. Also `ProblemNote`, the note over the code.
 */
import { useEffect, useRef, useState } from "react";
import { type Plan, currentMilestoneIndex, milestoneProgress, nextTask } from "../../modules/project_space";
import { Icon } from "../../modules/ui_kit";
import type { PanelName, Panels } from "./usePanels";
import type { PythonEnv } from "./pythonEnv";

/** What the footer shows and does. */
export interface StatusFooterProps {
  active: boolean;
  /** Which panels are open, and the buttons that open and close them. */
  panels: Panels;
  onTogglePanel: (name: PanelName) => void;
  /** Closes every panel, or brings them back ("Just the code"). */
  onToggleFocus: () => void;
  /** Failing tests in the latest run; 0 hides the red count. */
  failed: number;
  /** The git branch, or null without one; how many files changed; commits not pushed yet. */
  branch: string | null;
  changed: number;
  ahead: number;
  /** Opens the Commit page. */
  onCommit: () => void;
  /** For the current task and the mode; null without a plan. */
  plan: Plan | null;
  /** Opens the Project page (a click on the current task). */
  onOpenProject: () => void;
  /** Cursor position (1-based), or null when no file is open. */
  cursor: { line: number; column: number } | null;
  python: PythonEnv;
  /** Why Python smarts (basedpyright) are off, with how to install it; null while they work. */
  smartsNote: string | null;
}

/** The footer bar. */
export function StatusFooter(props: StatusFooterProps) {
  const { active, panels, onTogglePanel, failed, plan, cursor, python, smartsNote } = props;
  const anyOpen = panels.files || panels.terminal || panels.mentor;
  return (
    <footer className={`sbar${active ? " on" : ""}`} id="sbar" aria-hidden={!active}>
      <button id="tFiles" className={panels.files ? "on" : ""} title="Files (⌘B)" aria-pressed={panels.files} onClick={() => onTogglePanel("files")}>
        <Icon name="panelLeft" />
        Files
      </button>
      <button id="tTerm" className={panels.terminal ? "on" : ""} title="Terminal (⌘`)" aria-pressed={panels.terminal} onClick={() => onTogglePanel("terminal")}>
        <Icon name="panelBottom" />
        Terminal
        {failed > 0 && <span className="bad">{failed} failed</span>}
      </button>
      {props.branch && <BranchButton {...props} branch={props.branch} />}

      <span className="sp" />
      {plan && plan.milestones.length > 0 && <CurrentTask plan={plan} onOpenProject={props.onOpenProject} />}
      <span className="sfacts">
        {cursor && <span>Ln {cursor.line}, Col {cursor.column}</span>}
        <span title={python.interpreter}>{python.label}</span>
        {plan && <span title="Change it on the Plan or Project page">{plan.mode === "learn" ? "Learn" : "Build"}</span>}
        {smartsNote && <span title={smartsNote}>No Python smarts</span>}
      </span>
      <button id="tFocus" title={anyOpen ? "Just the code (⇧⌘B)" : "Bring the panels back (⇧⌘B)"} aria-label="Just the code" aria-pressed={!anyOpen} onClick={props.onToggleFocus}>
        <Icon name="focus" />
      </button>
    </footer>
  );
}

/** "⎇ main 3 ↑1": the branch, changed files and commits not pushed. Opens the Commit page. */
function BranchButton({ branch, changed, ahead, onCommit }: StatusFooterProps & { branch: string }) {
  const files = changed === 0 ? "nothing to commit" : `${changed} changed file${changed === 1 ? "" : "s"}, commit…`;
  return (
    <button id="hBranch" title={`On branch ${branch}: ${files}${ahead ? ` · ${ahead} not pushed` : ""}`} onClick={onCommit}>
      <Icon name="branch" />
      <span className="bname">{branch}</span>
      {changed > 0 && <em>{changed}</em>}
      {ahead > 0 && <span>↑{ahead}</span>}
    </button>
  );
}

/** One small bar per milestone, filled as far as it is done, and the task the person is on. */
function CurrentTask({ plan, onOpenProject }: { plan: Plan; onOpenProject: () => void }) {
  const barsRef = useRef<HTMLSpanElement>(null);
  const progress = plan.milestones.map((milestone) => Math.round(milestoneProgress(milestone) * 100));
  const widths = progress.join();
  // Set after drawing, so a change slides from the old width to the new one (the mockup's `fill()`).
  useEffect(() => {
    const values = widths.split(",");
    barsRef.current?.querySelectorAll("b").forEach((bar, i) => (bar.style.width = `${values[i]}%`));
  }, [widths]);

  const place = `Milestone ${currentMilestoneIndex(plan) + 1} of ${plan.milestones.length}`;
  const task = nextTask(plan)?.title;
  return (
    <button className="stask" title={`${place}${task ? `: ${task}` : ""} (Project, ⌘M)`} onClick={onOpenProject}>
      <span className="segs" ref={barsRef}>
        {plan.milestones.map((milestone) => <i key={milestone.id}><b /></i>)}
      </span>
      <span className="ms-task">{task ?? place}</span>
    </button>
  );
}

/** A short problem (a file that could not be saved or formatted) over the code's corner, until clicked away. */
export function ProblemNote({ text }: { text: string | null }) {
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (!text || text === dismissed) return null;
  return (
    <button className="cs-problem" role="status" title="Click to hide" onClick={() => setDismissed(text)}>
      {text}
    </button>
  );
}
