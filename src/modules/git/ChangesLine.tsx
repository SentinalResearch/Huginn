/**
 * `git` module: the quiet changes line at the bottom of the Files panel (mockup: `#openCommit`,
 * class `.chg2`): "3 changes +34 −2   Commit…". Clicking it opens the Commit page.
 *
 * Shows nothing when the project has no changes or is not a git repository. Its props
 * contract (`ChangesLineProps`) lives in CommitSheet.tsx with the Commit page's.
 */
import type { ChangesLineProps } from "./CommitSheet";
import { changesLabel, totals } from "./changes";
import { useChanges } from "./useChanges";

/** "3 changes +34 −2   Commit…", or nothing when the project is clean. */
export function ChangesLine({ root, onOpen, refreshSignal }: ChangesLineProps) {
  const { changes } = useChanges(root, refreshSignal);
  if (changes.length === 0) return null;
  const { added, removed } = totals(changes);
  return (
    <button className="chg2" id="openCommit" onClick={onOpen}>
      <span className="cd" />
      {changesLabel(changes.length)}
      <span className="ln">
        <i className="p">+{added}</i>
        <i className="n">−{removed}</i>
      </span>
      <span className="cm">Commit…</span>
    </button>
  );
}
