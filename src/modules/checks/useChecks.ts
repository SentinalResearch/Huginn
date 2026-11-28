/**
 * `checks` module: a React hook holding the latest test run and problems for a project.
 *
 * Used once, in App.tsx, which passes the result to every screen. When a project opens it
 * finds the project's Python and checks problems (Ruff). Tests run only when asked
 * (`runTests`: the Run tests button or ⌘U), because running them runs the person's code.
 * After each test run, problems are checked again. The Rust half is src-tauri/src/checks.rs.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { checkEnvironment, findProblems, runProjectTests } from "./api";
import { errorText, noteOf, toTestRun } from "./results";
import type { ChecksState, Problem, TestRun } from "./types";

/**
 * Test and problem results for the project at `root` (null when no project is open).
 *
 * Side effects: runs Ruff when `root` changes; runs pytest when `runTests` is called.
 * Results that arrive after the project changed are dropped, so one project's results never
 * show in another.
 */
export function useChecks(root: string | null): ChecksState {
  const [tests, setTests] = useState<TestRun | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState<string | undefined>();
  const [problemsNote, setProblemsNote] = useState<string | undefined>();
  const [environment, setEnvironment] = useState<string | undefined>();
  // The project open right now, for async results that finish later.
  const currentRoot = useRef(root);
  currentRoot.current = root;
  // A second Run tests while one runs would only race the first, so it is ignored.
  const runningNow = useRef(false);

  const refreshProblems = useCallback(async () => {
    if (!root) return;
    try {
      const report = await findProblems(root);
      if (currentRoot.current !== root) return;
      setProblems(report.problems);
      setProblemsNote(noteOf(report.note));
    } catch (error) {
      if (currentRoot.current === root) setProblemsNote(errorText(error));
    }
  }, [root]);

  const runTests = useCallback(async () => {
    if (!root || runningNow.current) return;
    runningNow.current = true;
    setRunning(true);
    try {
      const report = await runProjectTests(root);
      if (currentRoot.current !== root) return;
      setTests(toTestRun(report, Date.now()));
      setNote(noteOf(report.note));
    } catch (error) {
      if (currentRoot.current === root) setNote(errorText(error));
    } finally {
      runningNow.current = false;
      setRunning(false);
    }
    await refreshProblems();
  }, [root, refreshProblems]);

  // A new project: forget the old results, then find its Python and check problems.
  useEffect(() => {
    setTests(null);
    setProblems([]);
    setNote(undefined);
    setProblemsNote(undefined);
    setEnvironment(undefined);
    if (!root) return;
    checkEnvironment(root)
      .then((found) => currentRoot.current === root && setEnvironment(found.label))
      .catch(() => undefined); // Only the label is lost; the checks still say what's wrong.
    refreshProblems();
  }, [root, refreshProblems]);

  return { tests, problems, running, runTests, refreshProblems, note, problemsNote, environment };
}
