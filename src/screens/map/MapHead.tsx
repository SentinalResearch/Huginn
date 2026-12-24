/**
 * Map screen: the heading above the diagram (title, how to use it, the line legend) and the
 * quiet notes under it: tests not run yet, and files that could not be read.
 *
 * Matches the design's `.mhead` (CSS in src/styles/design/14-map.css); the notes under it are
 * the app's own, for states the design does not show (styled in map.css).
 */
import type { CodeMap } from "../../modules/code_map";
import type { ScreenProps } from "../types";
import { TitleText } from "../../modules/ui_kit";

/** The heading. `checks` offers Run tests when no run has happened yet. */
export function MapHead({ projectName, map, loading, checks }: { projectName: string; map: CodeMap | null; loading: boolean; checks: ScreenProps["checks"] }) {
  const broken = map?.files.filter((file) => file.error) ?? [];
  const hasTests = map?.functions.some((fn) => fn.isTest) ?? false;
  return (
    <>
      <div className="mhead">
        <div>
          <p className="lk2"><TitleText text={`How ${projectName || "the project"} fits together`} /></p>
          <p className="msub">Click a function to see what it does, what it calls and which tests check it. Double-click it, or click a line below, to open it in the code.</p>
        </div>
        <div className="mleg">
          <span>
            <i className="e1" />
            calls
          </span>
          <span>
            <i className="e2" />
            reads or writes
          </span>
          <span>
            <i className="e3" />
            tested by
          </span>
        </div>
      </div>
      {(broken.length > 0 || (hasTests && !checks.tests) || loading || (map?.skipped ?? 0) > 0) && (
        <div className="mnotes">
          {hasTests && !checks.tests && (
            <p>
              Tests haven't run yet, so there are no pass or fail marks.{" "}
              <button onClick={() => checks.runTests()} disabled={checks.running}>
                {checks.running ? "Running tests…" : "Run tests"}
              </button>
            </p>
          )}
          {broken.map((file) => (
            <p key={file.path}>
              Not on the map yet: <code>{file.path}</code> · {file.error}
            </p>
          ))}
          {(map?.skipped ?? 0) > 0 && <p>{map?.skipped} more files were left out: the folder is very big.</p>}
          {loading && map && <p>Reading the code again…</p>}
        </div>
      )}
    </>
  );
}

/** A calm message in place of the diagram (reading, nothing to show, or why it failed). */
export function MapMessage({ text }: { text: string }) {
  return <p className="mempty">{text}</p>;
}
