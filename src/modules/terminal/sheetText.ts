/**
 * `terminal` module: the small pieces of text the Terminal panel shows: tab counts, test
 * times, problem locations, the session label, and the one-click install command for a
 * missing pytest or Ruff.
 *
 * Pure functions, tested in sheetText.test.ts. Used by TerminalSheet.tsx and CheckPanes.tsx.
 */
import type { Problem, TestRun } from "../checks";

/** A count beside a tab name, and whether it is bad news (shown in red). */
export interface TabCount {
  text: string;
  bad: boolean;
}

/**
 * The Tests tab's count: the number failing (red) when any fail, else the number passed.
 * Null before any run, or when a run found no tests.
 */
export function testsTabCount(run: TestRun | null): TabCount | null {
  if (!run || run.tests.length === 0) return null;
  if (run.failed > 0) return { text: String(run.failed), bad: true };
  return { text: String(run.passed), bad: false };
}

/** The Problems tab's count, or null when there are none. */
export function problemsTabCount(problems: Problem[]): TabCount | null {
  return problems.length > 0 ? { text: String(problems.length), bad: false } : null;
}

/** A test's time as pytest prints it: "0.01s". */
export function formatSeconds(seconds: number): string {
  return `${seconds.toFixed(2)}s`;
}

/** Where a problem is: "habits.py:16". */
export function problemLocation(problem: Problem): string {
  return `${problem.file}:${problem.line}`;
}

/** The session label "zsh · .venv"; just the shell when the environment is not known yet. */
export function sessionLabel(shell: string, environment: string | undefined): string {
  return environment ? `${shell} · ${environment}` : shell;
}

/**
 * The install command inside a checks note such as "pytest isn't installed in .venv. Run:
 * .venv/bin/pip install pytest", widened to install both pytest and Ruff, since a new
 * environment usually lacks both and the Tests and Problems tabs each need one.
 *
 * @param note The checks module's note, or undefined.
 * @returns The command to type into the terminal ("… install pytest ruff"), or null when the
 *   note holds no pip install command.
 */
export function installCommandFrom(note: string | undefined): string | null {
  // The Rust half writes "Run: <pip> install <package>" (checks.rs, install_hint).
  const match = /Run: (.+ install) (pytest|ruff)\s*$/.exec(note ?? "");
  return match ? `${match[1]} pytest ruff` : null;
}
