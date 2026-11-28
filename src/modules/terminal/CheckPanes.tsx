/**
 * `terminal` module: the Tests and Problems tabs of the Terminal panel (mockup: the `.tpane`s
 * with `.tlist` rows). They only display what the `checks` module found; running is the
 * parent's job. A click on a row (or Enter on it) calls `onOpen`, so the person lands on the
 * test or the problem's line. When pytest or Ruff is missing, an "Install pytest and Ruff"
 * button types the install command into the terminal (`onInstall`), where the person sees it
 * run; nothing is installed without that click. Used by TerminalSheet.tsx.
 */
import type { KeyboardEvent } from "react";
import type { ChecksState, Problem, TestResult } from "../checks";
import { formatSeconds, installCommandFrom, problemLocation } from "./sheetText";

/** The one-click install for a missing pytest or Ruff, or nothing when the note has no command. */
function InstallButton({ note, onInstall }: { note: string | undefined; onInstall?: (command: string) => void }) {
  const command = installCommandFrom(note);
  if (!command || !onInstall) return null;
  return (
    <button title={command} onClick={() => onInstall(command)}>
      Install pytest and Ruff
    </button>
  );
}

/** What the Tests tab shows: real results, or a calm state while none exist. */
export function TestsPane(props: { checks: ChecksState; onRunTests: () => void; onOpen?: (file: string, name: string) => void; onInstall?: (command: string) => void }) {
  const { checks, onRunTests, onOpen } = props;
  if (checks.running) return <p className="tempty">Running tests…</p>;
  const run = checks.tests;
  if (!run || run.tests.length === 0) {
    return (
      <p className="tempty">
        {checks.note ?? "No test run yet."} <InstallButton note={checks.note} onInstall={props.onInstall} />{" "}
        <button onClick={onRunTests}>Run tests</button> <kbd>⌘U</kbd>
      </p>
    );
  }
  return (
    <ul className="tlist">
      {run.tests.map((test) => (
        <TestRow key={`${test.file}::${test.name}`} test={test} onOpen={onOpen && (() => onOpen(test.file, test.name))} />
      ))}
    </ul>
  );
}

/** One test: ✓ name and time, ✕ name and why (tinted), or – name skipped. */
function TestRow({ test, onOpen }: { test: TestResult; onOpen?: () => void }) {
  const where = `${test.file}::${test.name}`;
  if (!test.passed) {
    return (
      <li className="fail" title={where} {...openable(onOpen)}>
        <i className="bad">✕</i>
        {test.name}
        <small>{test.message}</small>
      </li>
    );
  }
  // Rust reports skipped tests as passed with the message "skipped".
  const skipped = test.message === "skipped";
  return (
    <li title={where} {...openable(onOpen)}>
      <i className={skipped ? "warn" : "ok"}>{skipped ? "–" : "✓"}</i>
      {test.name}
      <small>{skipped ? "skipped" : formatSeconds(test.seconds)}</small>
    </li>
  );
}

/** What the Problems tab shows: Ruff's findings as "file:line  message  Ruff · hint". */
export function ProblemsPane({ checks, onOpen, onInstall }: { checks: ChecksState; onOpen?: (file: string, line: number) => void; onInstall?: (command: string) => void }) {
  if (checks.problems.length === 0) {
    return (
      <p className="tempty">
        {checks.problemsNote ?? "No problems found."} <InstallButton note={checks.problemsNote} onInstall={onInstall} />
      </p>
    );
  }
  return (
    <ul className="tlist">
      {checks.problems.map((problem, index) => (
        <ProblemRow key={index} problem={problem} onOpen={onOpen && (() => onOpen(problem.file, problem.line))} />
      ))}
    </ul>
  );
}

/** One problem row; errors get the red mark, warnings and hints the amber one. */
function ProblemRow({ problem, onOpen }: { problem: Problem; onOpen?: () => void }) {
  return (
    <li {...openable(onOpen)}>
      <i className={problem.severity === "error" ? "bad" : "warn"}>!</i>
      {problemLocation(problem)}
      <span>{problem.message}</span>
      <small>{problem.source}</small>
    </li>
  );
}

/**
 * The props that make a row act like a link: clickable, reachable with Tab and opened with
 * Enter. Nothing when there is no `onOpen`, so the row stays plain text.
 */
function openable(onOpen?: () => void) {
  if (!onOpen) return {};
  return {
    role: "link",
    tabIndex: 0,
    "data-open": "",
    onClick: onOpen,
    onKeyDown: (event: KeyboardEvent<HTMLLIElement>) => event.key === "Enter" && onOpen(),
  };
}
