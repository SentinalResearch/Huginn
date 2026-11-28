/**
 * Project screen: which test results belong to a task, so the page can say "test fails" next to
 * the right task and tick the right "Done when" line on a ticket.
 *
 * The plan does not link tasks to tests, so we use two plain rules a reader can check by eye:
 *   1. A "Done when" line belongs to a test when it names it: either the exact function name
 *      ("test_checkin_new_habit") or all of its words ("checkin new habit", any order).
 *   2. A task belongs to a test when one of the task's files is the test's file, or one of its
 *      "Done when" lines names the test (rule 1).
 * Anything cleverer (guessing from similar words) would tick lines that are not really checked.
 *
 * Pure; used by projectText.ts and ticket.ts, tested in taskTests.test.ts.
 */
import type { TestResult, TestRun } from "../../modules/checks";
import type { Task } from "../../modules/project_space";

/** Words shorter than this ("a", "in") are too common to say a line names a test. */
const MIN_WORD_LENGTH = 3;

/** The words of a test name without its "test_" prefix: "test_checkin_new_habit" → checkin, new, habit. */
function testWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/^test_?/, "")
    .split(/[_\W]+/)
    .filter((word) => word.length >= MIN_WORD_LENGTH);
}

/** True when `line` names the test (rule 1 above). */
export function lineNamesTest(line: string, test: TestResult): boolean {
  const text = line.toLowerCase();
  if (text.includes(test.name.toLowerCase())) return true;
  const words = testWords(test.name);
  const lineWords = new Set(text.split(/[\W_]+/));
  return words.length > 0 && words.every((word) => lineWords.has(word));
}

/** The tests a "Done when" line names, from the latest run (none when tests have not run). */
export function testsForLine(line: string, run: TestRun | null): TestResult[] {
  return run ? run.tests.filter((test) => lineNamesTest(line, test)) : [];
}

/** The tests that belong to a task (rule 2 above). */
export function testsForTask(task: Task, run: TestRun | null): TestResult[] {
  if (!run) return [];
  return run.tests.filter((test) => task.files.includes(test.file) || task.doneWhen.some((line) => lineNamesTest(line, test)));
}

/** "ok" when every test a line names passed, "bad" when one failed, "" when it names none. */
export function lineState(line: string, run: TestRun | null): "ok" | "bad" | "" {
  const tests = testsForLine(line, run);
  if (tests.length === 0) return "";
  return tests.every((test) => test.passed) ? "ok" : "bad";
}
