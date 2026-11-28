/**
 * `checks` module: the shape of test runs and problems, shared by the header (tests count),
 * the Terminal panel (Tests and Problems tabs), the Mentor, and the Project and Close pages.
 *
 * FOUNDATION CONTRACT: other screens build against these types. Change them only together with
 * every screen that reads them.
 */

/** One test from a pytest run. */
export interface TestResult {
  /** Test function name, e.g. "test_checkin_new_habit". */
  name: string;
  /** File it lives in, relative to the project, e.g. "tests/test_habits.py". */
  file: string;
  passed: boolean;
  /** Seconds it took. */
  seconds: number;
  /** Why it failed, one line (e.g. "KeyError: 'read' · line 6"), or "" when it passed. */
  message: string;
}

/** The latest test run. */
export interface TestRun {
  tests: TestResult[];
  passed: number;
  failed: number;
  /** When it finished, as Date.now(). */
  ranAt: number;
}

/** One problem from a linter or type checker. */
export interface Problem {
  /** File relative to the project, e.g. "habits.py". */
  file: string;
  line: number;
  message: string;
  /** Which tool found it and how serious, e.g. "Ruff · hint". */
  source: string;
  severity: "error" | "warning" | "hint";
}

/** Everything the checks module knows right now, plus actions. */
export interface ChecksState {
  tests: TestRun | null;
  problems: Problem[];
  /** True while tests run. */
  running: boolean;
  /** Runs the project's tests (pytest) and refreshes problems. */
  runTests: () => Promise<void>;
  /** Re-checks problems (Ruff) without running tests. */
  refreshProblems: () => Promise<void>;
}
