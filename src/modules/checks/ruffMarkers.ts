/**
 * `checks` module: draws Ruff's problems as squiggles in the editor (Monaco markers), the only
 * Monaco code in this module.
 *
 * Ruff checks the files on disk, so the squiggles show the last saved text; the Code screen
 * asks for a new check after every save (`refreshProblems`). Monaco moves existing squiggles
 * along with typing until then. The markers have their own owner ("ruff"), so basedpyright's
 * type errors (owner "basedpyright") are kept separately and both show at once.
 */
import { useEffect } from "react";
import { monaco } from "../editor";
import { problemMarks } from "./problemMarks";
import type { Problem } from "./types";

/** The marker owner name for Ruff. */
const OWNER = "ruff";

/** The project-relative path of a model, or null when it is not a file inside `root`. */
function relativeTo(model: monaco.editor.ITextModel, root: string): string | null {
  const prefix = root.replace(/\/+$/, "") + "/";
  return model.uri.scheme === "file" && model.uri.path.startsWith(prefix) ? model.uri.path.slice(prefix.length) : null;
}

/** Sets one model's Ruff squiggles from `problems` (clears them when it has none). */
function mark(model: monaco.editor.ITextModel, root: string, problems: Problem[]) {
  const relative = relativeTo(model, root);
  if (relative === null) return;
  const markers = problemMarks(problems, relative).map(({ severity, ...rest }) => ({ ...rest, severity: monaco.MarkerSeverity[severity] }));
  monaco.editor.setModelMarkers(model, OWNER, markers);
}

/**
 * Keeps the Ruff squiggles of every open file of project `root` in step with `problems`,
 * including files opened later. Side effect: Monaco markers; cleared when the project closes.
 */
export function useRuffMarkers(root: string | null, problems: Problem[]): void {
  useEffect(() => {
    if (!root) return;
    monaco.editor.getModels().forEach((model) => mark(model, root, problems));
    const created = monaco.editor.onDidCreateModel((model) => mark(model, root, problems));
    return () => {
      created.dispose();
      monaco.editor.getModels().forEach((model) => monaco.editor.setModelMarkers(model, OWNER, []));
    };
  }, [root, problems]);
}
