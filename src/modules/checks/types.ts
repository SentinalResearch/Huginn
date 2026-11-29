/**
 * `checks` module: the shape of test runs and problems, shared by the header (tests count),
 * the Terminal panel (Tests and Problems tabs), the Mentor, and the Project and Close pages.
 *
 * FOUNDATION CONTRACT: other screens build against these types. Change them only together with
 * every screen that reads them. Optional fields were added later; older readers can ignore them.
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
  /** The failing tests' tracebacks, trimmed, for the mentor. "" or missing when all passed. */
  output?: string;
}

/** One problem from a linter or type checker. */
export interface Problem {
  /** File relative to the project, e.g. "habits.py". */
  file: string;
  line: number;
  /** 1-based column where it starts; missing from older reports. */
  column?: number;
  /** Where it ends (1-based line, and the column just after it), for the editor's squiggle. */
  endLine?: number;
  endColumn?: number;
  /** The rule's code, such as "F401"; null for a syntax error. */
  code?: string | null;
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
  /**
   * Something to tell the person about the tests, or missing: "No tests found yet…", or
   * "pytest isn't installed in .venv. Run: .venv/bin/pip install pytest".
   */
  note?: string;
  /** Something to tell the person about problems, e.g. that Ruff isn't installed. */
  problemsNote?: string;
  /** Short name of the Python the checks use: ".venv", an environment name, or "python3". */
  environment?: string;
  /** Runs the project's tests (pytest) and refreshes problems. */
  runTests: () => Promise<void>;
  /** Re-checks problems (Ruff) without running tests. */
  refreshProblems: () => Promise<void>;
}
