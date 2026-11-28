/**
 * `checks` module: turns what Rust reports into the shapes screens read (types.ts).
 *
 * Pure functions, no Tauri, tested in results.test.ts. Used by useChecks.ts.
 */
import type { TestReport } from "./api";
import type { TestRun } from "./types";

/**
 * The `TestRun` for a report, or null when pytest could not run at all (no Python, no pytest,
 * stopped). Null keeps "never ran" apart from "ran and found no tests" (an empty run).
 * `now` is when it finished, as Date.now().
 */
export function toTestRun(report: TestReport, now: number): TestRun | null {
  if (!report.ran) return null;
  const failed = report.tests.filter((test) => !test.passed).length;
  return {
    tests: report.tests,
    passed: report.tests.length - failed,
    failed,
    ranAt: now,
    output: report.output,
  };
}

/** The note to show, or undefined for none (Rust sends null). */
export function noteOf(note: string | null | undefined): string | undefined {
  return note ? note : undefined;
}

/** A thrown error as one readable line, for notes. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
