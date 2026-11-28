/**
 * `terminal` module: the Tests and Problems tabs of the Terminal panel (mockup: the `.tpane`s
 * with `.tlist` rows). They only display what the `checks` module found; running is the
 * parent's job. Used by TerminalSheet.tsx.
 */
import type { ChecksState, Problem, TestResult } from "../checks";
import { formatSeconds, problemLocation } from "./sheetText";

/** What the Tests tab shows: real results, or a calm state while none exist. */
export function TestsPane({ checks, onRunTests }: { checks: ChecksState; onRunTests: () => void }) {
  if (checks.running) return <p className="tempty">Running tests…</p>;
  const run = checks.tests;
  if (!run || run.tests.length === 0) {
    return (
      <p className="tempty">
        {checks.note ?? "No test run yet."} <button onClick={onRunTests}>Run tests</button> <kbd>⌘U</kbd>
      </p>
    );
  }
  return (
    <ul className="tlist">
      {run.tests.map((test) => (
        <TestRow key={`${test.file}::${test.name}`} test={test} />
      ))}
    </ul>
  );
}

/** One test: ✓ name and time, ✕ name and why (tinted), or – name skipped. */
function TestRow({ test }: { test: TestResult }) {
  const where = `${test.file}::${test.name}`;
  if (!test.passed) {
    return (
      <li className="fail" title={where}>
        <i className="bad">✕</i>
        {test.name}
        <small>{test.message}</small>
      </li>
    );
  }
  // Rust reports skipped tests as passed with the message "skipped".
  const skipped = test.message === "skipped";
  return (
    <li title={where}>
      <i className={skipped ? "warn" : "ok"}>{skipped ? "–" : "✓"}</i>
      {test.name}
      <small>{skipped ? "skipped" : formatSeconds(test.seconds)}</small>
    </li>
  );
}

/** What the Problems tab shows: Ruff's findings as "file:line  message  Ruff · hint". */
export function ProblemsPane({ checks }: { checks: ChecksState }) {
  if (checks.problems.length === 0) {
    return <p className="tempty">{checks.problemsNote ?? "No problems found."}</p>;
  }
  return (
    <ul className="tlist">
      {checks.problems.map((problem, index) => (
        <ProblemRow key={index} problem={problem} />
      ))}
    </ul>
  );
}

/** One problem row; errors get the red mark, warnings and hints the amber one. */
function ProblemRow({ problem }: { problem: Problem }) {
  return (
    <li>
      <i className={problem.severity === "error" ? "bad" : "warn"}>!</i>
      {problemLocation(problem)}
      <span>{problem.message}</span>
      <small>{problem.source}</small>
    </li>
  );
}
