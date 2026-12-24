/**
 * `mentor_chat` module: the small pieces of context the Mentor gets besides the open file.
 *
 * - terminalSummary: the latest test failures and problems, as short lines ("Include terminal").
 * - taskLine: the task the person is on, from the plan.
 * - withCodeRoom: the open file with the room it may take in a prompt.
 * - refLabel: the "habits.py:16" chip on the person's question.
 *
 * Pure functions only; tested in context.test.ts.
 */
import type { ChecksState, Problem } from "../checks";
import type { Plan } from "../project_space";
import { nextTask } from "../project_space";
import type { CodeContext } from "../prompts";
import { estimateTokens, questionRoom } from "../prompts";

/** At most this many failed tests and problems are sent: enough to help, small enough for a local model. */
export const MAX_TERMINAL_LINES = 8;

/** Errors first, then warnings, then hints: the most useful lines survive the cut. */
const SEVERITY_ORDER: Record<Problem["severity"], number> = { error: 0, warning: 1, hint: 2 };

/**
 * The latest test failures and problems as plain lines, or "" when everything is fine or
 * nothing has run. Example line: "FAILED tests/test_habits.py::test_checkin_new_habit: KeyError".
 */
export function terminalSummary(checks: Pick<ChecksState, "tests" | "problems"> | undefined): string {
  if (!checks) return "";
  const lines: string[] = [];
  const run = checks.tests;
  if (run) {
    lines.push(`pytest: ${run.passed} passed, ${run.failed} failed`);
    for (const test of run.tests.filter((t) => !t.passed)) {
      lines.push(`FAILED ${test.file}::${test.name}${test.message ? `: ${test.message}` : ""}`);
    }
  }
  const problems = [...checks.problems].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  for (const problem of problems) {
    lines.push(`${problem.file}:${problem.line} ${problem.severity}: ${problem.message} (${problem.source})`);
  }
  // A run where all passed and no problems is not worth the model's attention.
  if (run && run.failed === 0 && problems.length === 0) return "";
  return lines.slice(0, MAX_TERMINAL_LINES + 1).join("\n");
}

/** The current task in one line ("T-7 Check in a habit: When I run …"), or "" without a plan. */
export function taskLine(plan: Plan | null | undefined): string {
  if (!plan) return "";
  const task = nextTask(plan);
  if (!task) return "";
  return `${task.id} ${task.title}${task.what ? `: ${task.what}` : ""}`;
}

/**
 * The open file, allowed to fill what is left of the model's context window.
 *
 * @param rest Everything else in the request, as text.
 * @param contextTokens The model's context window.
 * @param answerTokens The longest answer allowed.
 */
export function withCodeRoom(context: CodeContext | null, rest: string, contextTokens: number, answerTokens: number): CodeContext | null {
  return context && { ...context, maxTokens: Math.max(0, questionRoom(contextTokens, answerTokens) - estimateTokens(rest)) };
}

/** The chip on a question: "habits.py:16", "habits.py" without a cursor line, or "" with no file. */
export function refLabel(context: CodeContext | null): string {
  if (!context) return "";
  return context.cursorLine ? `${context.fileName}:${context.cursorLine}` : context.fileName;
}

/** The last part of a path ("/a/b/habits.py" → "habits.py"). Works with / and \ separators. */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] ?? path;
}
