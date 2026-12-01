/**
 * `setup_check` module: a React hook that holds the tool rows' facts and runs their Fixes.
 *
 * It checks once when the screen opens (and when the project changes), on "Check again", and
 * after every Fix, so a row turns green as soon as its install finished. Only one Fix runs at a
 * time: installs into one environment must not overlap.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { FixAction, InstallResult, SetupTools, setupCheckStatus, setupInstall } from "./api";

/** The Fix running now, or the last one's outcome. */
export type FixState =
  | { state: "idle" }
  | { state: "running"; action: FixAction; command: string }
  | { state: "done"; action: FixAction; result: InstallResult }
  | { state: "failed"; action: FixAction; error: string };

/** What the hook returns. */
export interface SetupCheckHandle {
  /** The latest facts, or null while the first check runs. */
  tools: SetupTools | null;
  /** True while a check runs. */
  checking: boolean;
  fix: FixState;
  /** Checks everything again. */
  refresh: () => void;
  /**
   * Runs one Fix (only on a click or Tab), then checks again. Resolves with what it did, or
   * null when it was ignored (another Fix runs) or could not start. Never rejects.
   */
  runFix: (action: FixAction, command: string, onLine?: (line: string) => void) => Promise<InstallResult | null>;
}

/**
 * Holds the Setup check for the project at `root` (null: none open). `active` is true while the
 * screen shows: checks run only then. Side effects: the checks run programs; a Fix installs.
 */
export function useSetupCheck(root: string | null, active: boolean): SetupCheckHandle {
  const [tools, setTools] = useState<SetupTools | null>(null);
  const [checking, setChecking] = useState(false);
  const [fix, setFix] = useState<FixState>({ state: "idle" });
  // Counts checks, so an older, slower answer never replaces a newer one.
  const checkCount = useRef(0);

  const refresh = useCallback(() => {
    const count = ++checkCount.current;
    setChecking(true);
    setupCheckStatus(root)
      .then((found) => count === checkCount.current && setTools(found))
      .catch((error) => console.error("Setup check failed:", error))
      .finally(() => count === checkCount.current && setChecking(false));
  }, [root]);

  useEffect(() => {
    if (active) refresh();
  }, [active, refresh]);

  // Whether a Fix runs now, read by runFix without making it change on every state change.
  const running = useRef(false);

  const runFix = useCallback(
    async (action: FixAction, command: string, onLine?: (line: string) => void): Promise<InstallResult | null> => {
      if (running.current) return null;
      running.current = true;
      setFix({ state: "running", action, command });
      try {
        const result = await setupInstall(root, action, onLine);
        setFix({ state: "done", action, result });
        return result;
      } catch (error) {
        setFix({ state: "failed", action, error: String(error) });
        return null;
      } finally {
        running.current = false;
        refresh();
      }
    },
    [root, refresh],
  );

  return { tools, checking, fix, refresh, runFix };
}
