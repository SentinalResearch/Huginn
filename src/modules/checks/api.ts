/**
 * `checks` module: the calls into the Rust half (src-tauri/src/checks.rs).
 * The only file in this module that talks to Tauri. Used by useChecks.ts.
 */
import { invoke } from "@tauri-apps/api/core";
import type { Problem, TestResult } from "./types";

/** The Python the checks use, as Rust's `checks::Environment` sends it. */
export interface Environment {
  /** Path of the interpreter. */
  python: string;
  /** Short name: ".venv", an environment folder name, or "python3". */
  label: string;
}

/** One test run, as Rust's `checks::TestReport` sends it. */
export interface TestReport {
  /** False when pytest could not run at all; `note` says why. */
  ran: boolean;
  tests: TestResult[];
  note: string | null;
  /** The failing tests' tracebacks, trimmed. */
  output: string;
}

/** One problems check, as Rust's `checks::ProblemReport` sends it. */
export interface ProblemReport {
  problems: Problem[];
  note: string | null;
}

/** Which Python the checks use for the project at `root`. Never fails. */
export function checkEnvironment(root: string): Promise<Environment> {
  return invoke<Environment>("checks_environment", { root });
}

/**
 * Runs the project's tests with `<python> -m pytest -q` (at most two minutes).
 * Side effect: the person's tests run. Never rejects for test problems; see `note`.
 */
export function runProjectTests(root: string): Promise<TestReport> {
  return invoke<TestReport>("checks_run_tests", { root });
}

/** Runs `ruff check` on the project. A missing Ruff gives no problems and a `note`. */
export function findProblems(root: string): Promise<ProblemReport> {
  return invoke<ProblemReport>("checks_problems", { root });
}

/** What a format answered, as Rust's `checks::format::FormatResult` sends it. */
export interface FormatResult {
  /** The formatted text, or null when it could not be formatted (see `note`). */
  text: string | null;
  /** Why not: Ruff missing, or a syntax error in the code. */
  note: string | null;
}

/**
 * Formats `text` (the contents of `path`, unsaved edits included) with `ruff format`, using the
 * project's Ruff settings. Never rejects for Ruff problems; see `note`. Writes nothing.
 */
export function formatCode(root: string, path: string, text: string): Promise<FormatResult> {
  return invoke<FormatResult>("checks_format", { root, path, text });
}
