/**
 * Code screen: the thin bar along the bottom of the window (mockup `footer.sbar#sbar`):
 *
 *   [Files] [Terminal 1 failed]                main  Python 3.12 (.venv)  Ln 16, Col 17  UTF-8  Build mode
 *
 * The left buttons open and close the Files and Terminal panels (⌘B, ⌘`). The right side is
 * quiet status; "No Python smarts" appears after the Python label when basedpyright is missing
 * or stopped, and its tooltip says how to install it. Shown only while the Code screen is showing (`.sbar.on`). Display only: the
 * screen passes everything in.
 */
import type { ProjectMode } from "../../modules/project_space";

/** What the footer shows. */
export interface StatusFooterProps {
  active: boolean;
  filesOpen: boolean;
  terminalOpen: boolean;
  onToggleFiles: () => void;
  onToggleTerminal: () => void;
  /** Failing tests in the latest run; 0 hides the red count. */
  failed: number;
  branch: string | null;
  /** e.g. "Python 3.12 (.venv)". */
  pythonLabel: string;
  /** The interpreter path, shown as the label's tooltip. */
  interpreter: string;
  /** Cursor position (1-based), or null when no file is open. */
  cursor: { line: number; column: number } | null;
  /** The project's mode, shown at the right end ("Build mode", "Learn mode"); null without a plan. */
  mode: ProjectMode | null;
  /** A short problem to mention (a file could not be saved), or null. */
  error: string | null;
  /** Why Python smarts (basedpyright) are off, with how to install it; null while they work. */
  smartsNote?: string | null;
}

/** The footer bar. */
export function StatusFooter(props: StatusFooterProps) {
  return (
    <footer className={`sbar${props.active ? " on" : ""}`} id="sbar" aria-hidden={!props.active}>
      <button id="tFiles" className={props.filesOpen ? "on" : ""} title="Files (⌘B)" aria-pressed={props.filesOpen} onClick={props.onToggleFiles}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M2.5 4.5h4l1.5 1.5h5.5v6h-11z" />
        </svg>
        Files
      </button>
      <button id="tTerm" className={props.terminalOpen ? "on" : ""} title="Terminal (⌘`)" aria-pressed={props.terminalOpen} onClick={props.onToggleTerminal}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M3.5 5l3 3-3 3M8.5 11.5h4" />
        </svg>
        Terminal
        {props.failed > 0 && <span className="bad">{props.failed} failed</span>}
      </button>
      {props.error && (
        <span className="cs-error" title={props.error}>
          {props.error}
        </span>
      )}

      <span className="sp" />
      {props.branch && <span>{props.branch}</span>}
      <span title={props.interpreter}>{props.pythonLabel}</span>
      {props.smartsNote && (
        <span title={props.smartsNote}>
          No Python smarts
        </span>
      )}
      {props.cursor && (
        <span>
          Ln {props.cursor.line}, Col {props.cursor.column}
        </span>
      )}
      <span>UTF-8</span>
      {props.mode && <span className="lm">{props.mode === "learn" ? "Learn mode" : "Build mode"}</span>}
    </footer>
  );
}
