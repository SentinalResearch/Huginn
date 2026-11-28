/**
 * `code_map` module: joins the latest pytest run (from the `checks` module) to the map, so each
 * box says whether its tests pass, and each line of a function can say "fails here".
 *
 * Pure functions over plain data (a TestRun is passed in, never fetched); tested in
 * testStatus.test.ts.
 */
import type { TestResult, TestRun } from "../checks";
import { testsOf } from "./graph";
import type { CodeMap, MapFunction } from "./types";

/** The dot on a box: tests pass, a test fails, or nothing to show (no tests, or not run yet). */
export type Dot = "ok" | "bad" | "none";

/** What a function's tests say, as a dot and a short label for its header. */
export interface FunctionStatus {
  dot: Dot;
  /** "2 tests pass", "1 of 3 fails", "no tests yet", or "tests not run yet". */
  label: string;
}

/**
 * The pytest result of a test function, or undefined when it has none (not run yet).
 * A parametrized test ("test_add[1]", "test_add[2]") fails if any of its cases fails.
 */
export function resultOf(test: MapFunction, run: TestRun | null): TestResult | undefined {
  const cases = (run?.tests ?? []).filter((result) => result.file === test.file && baseName(result.name) === test.name);
  return cases.find((result) => !result.passed) ?? cases[0];
}

/** A test name without its parameters: "test_add[1]" → "test_add". */
function baseName(name: string): string {
  const bracket = name.indexOf("[");
  return bracket === -1 ? name : name.slice(0, bracket);
}

/** The ids of the test functions that failed in `run`. */
export function failingTestIds(map: CodeMap, run: TestRun | null): Set<string> {
  return new Set(map.functions.filter((fn) => fn.isTest && resultOf(fn, run)?.passed === false).map((fn) => fn.id));
}

/** The dot of a test function's own box. */
export function testDot(test: MapFunction, run: TestRun | null): Dot {
  const result = resultOf(test, run);
  if (!result) return "none";
  return result.passed ? "ok" : "bad";
}

/** What the tests of `fn` say (for a test function: its own result). */
export function statusOf(map: CodeMap, fn: MapFunction, run: TestRun | null): FunctionStatus {
  if (fn.isTest) {
    const dot = testDot(fn, run);
    return { dot, label: dot === "none" ? "not run yet" : dot === "ok" ? "passes" : "fails" };
  }
  const tests = testsOf(map, fn.id);
  if (tests.length === 0) return { dot: "none", label: "no tests yet" };
  const results = tests.map((test) => resultOf(test, run)).filter((r): r is TestResult => !!r);
  if (results.length === 0) return { dot: "none", label: "tests not run yet" };
  const failed = results.filter((r) => !r.passed).length;
  if (failed > 0) return { dot: "bad", label: `${failed} of ${results.length} fail${failed === 1 ? "s" : ""}` };
  return { dot: "ok", label: results.length === 1 ? "1 test passes" : `${results.length} tests pass` };
}

/** One "fails here" mark on a line of a function. */
export interface LineFailure {
  /** 1-based line in the function's file. */
  line: number;
  /** The error, e.g. "KeyError: 'run'". */
  reason: string;
  /** The failing test, e.g. "test_checkin_new_habit". */
  test: string;
}

/**
 * The lines of `fn` where a failing test broke, from each failure's one-line message
 * ("KeyError: 'run' · habits.py:20", or "· line 6" for the test's own file). Only the last
 * place of each traceback is named, which is where the error was raised.
 */
export function failuresIn(fn: MapFunction, run: TestRun | null): LineFailure[] {
  const found: LineFailure[] = [];
  for (const result of run?.tests ?? []) {
    if (result.passed) continue;
    const place = placeOf(result);
    if (!place || place.file !== fn.file || place.line < fn.line || place.line > fn.endLine) continue;
    if (!found.some((f) => f.line === place.line)) found.push({ line: place.line, reason: place.reason, test: baseName(result.name) });
  }
  return found;
}

/**
 * Reads where a failure happened from its message. The message format comes from
 * src-tauri/src/checks.rs `failure_message`: "<reason> · line <n>" (in the test file itself)
 * or "<reason> · <file>:<n>" (somewhere else).
 */
export function placeOf(result: TestResult): { file: string; line: number; reason: string } | null {
  const split = result.message.lastIndexOf(" · ");
  if (split === -1) return null;
  const reason = result.message.slice(0, split);
  const where = result.message.slice(split + 3);
  const inTest = /^line (\d+)$/.exec(where);
  if (inTest) return { file: result.file, line: Number(inTest[1]), reason };
  const elsewhere = /^(.+\.py):(\d+)$/.exec(where);
  if (elsewhere) return { file: elsewhere[1], line: Number(elsewhere[2]), reason };
  return null;
}
