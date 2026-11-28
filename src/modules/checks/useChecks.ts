/**
 * `checks` module: a React hook holding the latest test run and problems for a project.
 *
 * PLACEHOLDER from the foundation: returns empty results so every screen can be built now.
 * The Terminal/Checks agent replaces the body with real pytest and Ruff runs (Rust half:
 * src-tauri/src/checks.rs), keeping this signature.
 */
import { useCallback, useState } from "react";
import type { ChecksState, Problem, TestRun } from "./types";

/** Test and problem results for the project at `root` (null when no project is open). */
export function useChecks(root: string | null): ChecksState {
  const [tests] = useState<TestRun | null>(null);
  const [problems] = useState<Problem[]>([]);
  const runTests = useCallback(async () => void root, [root]);
  const refreshProblems = useCallback(async () => void root, [root]);
  return { tests, problems, running: false, runTests, refreshProblems };
}
