/**
 * Start screen: a React hook that finds the Pythons and Conda environments on this Mac.
 *
 * Used by NewProjectPanel.tsx. Detection runs real programs (`python --version`,
 * `conda env list`), which takes a moment, so it starts only the first time the New project
 * panel opens, and the answer is kept while the app runs.
 */
import { useEffect, useState } from "react";
import { CondaInfo, PythonFound, detectCondaEnvs, detectPythons } from "../../modules/project_setup";

/** What was found. `detecting` is true until both searches finish. */
export interface Environments {
  pythons: PythonFound[];
  conda: CondaInfo;
  detecting: boolean;
}

/** No Conda: the value used before detection and when detection fails. */
const NO_CONDA: CondaInfo = { conda: null, envs: [] };

/**
 * Detects interpreters once `wanted` first becomes true. A failed search counts as "none
 * found", so the panel still works (the hint then says so). Side effect: runs detection.
 */
export function useEnvironments(wanted: boolean): Environments {
  const [started, setStarted] = useState(false);
  const [found, setFound] = useState<Environments>({ pythons: [], conda: NO_CONDA, detecting: true });

  useEffect(() => {
    if (wanted) setStarted(true);
  }, [wanted]);

  useEffect(() => {
    if (!started) return;
    let current = true;
    Promise.all([detectPythons().catch(() => []), detectCondaEnvs().catch(() => NO_CONDA)]).then(([pythons, conda]) => {
      if (current) setFound({ pythons, conda, detecting: false });
    });
    return () => {
      current = false;
    };
  }, [started]);

  return found;
}
