/**
 * `git` module: the quiet "N changes · Commit…" line at the bottom of the Files panel, and the
 * Commit page it opens (mockup: `.chg2` and `.sheet.commit`).
 *
 * FOUNDATION CONTRACT (props) with PLACEHOLDER bodies. The Terminal/Commit agent builds them
 * from docs/design/mentor-editor.html (`#openCommit`, `#commit`); the Code screen places them.
 */
import type { ChecksState } from "../checks";
import type { ModelSettingsHandle } from "../model_settings";

export interface ChangesLineProps {
  /** Project folder. */
  root: string;
  /** Opens the Commit page. */
  onOpen: () => void;
}

/** "3 changes +34 −2   Commit…". Shows nothing when there are no changes. */
export function ChangesLine({ onOpen }: ChangesLineProps) {
  return (
    <button className="chg2" onClick={onOpen}>
      <span className="cd" />
      Changes<span className="cm">Commit…</span>
    </button>
  );
}

export interface CommitSheetProps {
  root: string;
  open: boolean;
  onClose: () => void;
  /** For the commit message the mentor drafts from the changes. */
  models: ModelSettingsHandle;
  /** To warn when tests fail ("1 test is failing. You can commit work in progress…"). */
  checks: ChecksState;
  /** Called after a successful commit, so the file tree and header can refresh. */
  onCommitted: () => void;
}

export function CommitSheet({ open, onClose }: CommitSheetProps) {
  return (
    <div className={`sheet commit${open ? " on" : ""}`} role="dialog" aria-label="Commit">
      <div className="ch">
        <b>Commit</b>
        <button className="tib" aria-label="Close" onClick={onClose}>×</button>
      </div>
    </div>
  );
}
