/**
 * `checks` module: which squiggles a file's Ruff problems become in the editor.
 *
 * Pure (no Monaco import), tested in problemMarks.test.ts; ruffMarkers.ts hands the result to
 * Monaco. Severities are returned as the names of Monaco's MarkerSeverity members, so the
 * numbers come from Monaco itself and can never drift.
 */
import type { Problem } from "./types";

/** One squiggle: a 1-based range (end column exclusive), how serious, and the text shown on hover. */
export interface ProblemMark {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
  /** Error: red. Warning: amber (likely bugs, `F` rules). Info: a quiet blue line (style). */
  severity: "Error" | "Warning" | "Info";
  message: string;
  source: "Ruff";
  code?: string;
}

/** Our three severities → Monaco's. Style hints are "Info", not Monaco's "Hint" (three faint dots nobody notices). */
const SEVERITY: Record<Problem["severity"], ProblemMark["severity"]> = { error: "Error", warning: "Warning", hint: "Info" };

/**
 * The squiggles for the file `relativeFile` (relative to the project, as Ruff's problems name
 * files). A problem with no end, or an end at its start (a syntax error at the end of a line),
 * still gets one character, so it can be seen and pointed at.
 */
export function problemMarks(problems: Problem[], relativeFile: string): ProblemMark[] {
  return problems
    .filter((problem) => problem.file === relativeFile && problem.line > 0)
    .map((problem) => {
      const startColumn = Math.max(problem.column ?? 1, 1);
      const endLineNumber = Math.max(problem.endLine ?? problem.line, problem.line);
      const endColumn = problem.endColumn ?? startColumn;
      const empty = endLineNumber === problem.line && endColumn <= startColumn;
      return {
        startLineNumber: problem.line,
        startColumn,
        endLineNumber,
        endColumn: empty ? startColumn + 1 : endColumn,
        severity: SEVERITY[problem.severity],
        message: problem.message,
        source: "Ruff",
        code: problem.code ?? undefined,
      };
    });
}
