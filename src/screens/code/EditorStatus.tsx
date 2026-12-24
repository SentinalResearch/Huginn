/**
 * Code screen: the quiet facts at the end of the tab row, and the note for a problem.
 *
 *   … tabs …                    Ln 27, Col 5   Python 3.12 (.venv)   Build     ‹ › split
 *
 * They used to have a bar of their own along the bottom of the window; here they take no room
 * from the code. Display only: CodeScreen passes everything in.
 */
import { useState } from "react";
import type { ProjectMode } from "../../modules/project_space";
import type { PythonEnv } from "./pythonEnv";

/** What the status shows. */
export interface EditorStatusProps {
  /** Cursor position (1-based). */
  cursor: { line: number; column: number };
  python: PythonEnv;
  /** Why Python smarts (basedpyright) are off, with how to install it; null while they work. */
  smartsNote: string | null;
  /** The project's mode; null without a plan. */
  mode: ProjectMode | null;
}

/** Cursor place, Python and mode. "No Python smarts" shows when basedpyright is missing or stopped. */
export function EditorStatus({ cursor, python, smartsNote, mode }: EditorStatusProps) {
  return (
    <>
      <span>Ln {cursor.line}, Col {cursor.column}</span>
      <span title={python.interpreter}>{python.label}</span>
      {smartsNote && <span title={smartsNote}>No Python smarts</span>}
      {mode && <span title="Set on the Plan page">{mode === "learn" ? "Learn" : "Build"}</span>}
    </>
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
