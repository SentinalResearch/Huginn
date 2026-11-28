/**
 * `editor` module: the row of file tabs above the code, with the crumbs on the right
 * (mockup: `.ftabs` in docs/design/mentor-editor.html).
 *
 *   [py habits.py ●] [py storage.py ×] [py test_habits.py 1 ×]      habit-tracker › habits.py › add_checkin
 *
 * Only draws the tabs and reports clicks; the tab state lives in openFiles.ts. Used by the
 * Code screen. Each tab shows the file badge, a dot for unsaved changes, the number of failing
 * tests in that file (red), and × to close. A middle click closes a tab too.
 */
import { fileBadge } from "../files";
import { OpenFile, isDirty } from "./openFiles";

/** The crumbs at the right end: project › file › function. */
export interface TabCrumbs {
  project: string;
  file: string;
  /** The function or class around the cursor, or null at the top level. */
  symbol: string | null;
}

/** What the tab row needs from its parent. */
export interface EditorTabsProps {
  files: OpenFile[];
  activePath: string | null;
  /** Called when a tab is clicked. */
  onSelect: (path: string) => void;
  /** Called when a tab's × is clicked (or the tab is middle-clicked). */
  onClose: (path: string) => void;
  /** How many tests fail in a file (shown red on its tab); 0 hides the count. */
  failuresOf?: (path: string) => number;
  /** The crumbs for the file in front; omitted when no file is open. */
  crumbs?: TabCrumbs | null;
}

/** The middle mouse button, in MouseEvent.button numbering. */
const MIDDLE_BUTTON = 1;

/** File name from a path, for the tab label. */
function nameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Draws one tab per open file, then the crumbs. */
export function EditorTabs({ files, activePath, onSelect, onClose, failuresOf, crumbs }: EditorTabsProps) {
  return (
    <div className="ftabs" role="tablist">
      {files.map((file) => {
        const name = nameOf(file.path);
        const failures = failuresOf?.(file.path) ?? 0;
        return (
          <button
            key={file.path}
            role="tab"
            aria-selected={file.path === activePath}
            className={file.path === activePath ? "on" : ""}
            title={file.path}
            onClick={() => onSelect(file.path)}
            onAuxClick={(event) => event.button === MIDDLE_BUTTON && onClose(file.path)}
          >
            <span className="fi">{fileBadge(name).label}</span>
            {name}
            {isDirty(file) && <i className="mod" aria-label="unsaved changes" />}
            {failures > 0 && (
              <em className="bad" title={`${failures} failing test${failures === 1 ? "" : "s"}`}>
                {failures}
              </em>
            )}
            <b
              className="x"
              title="Close"
              role="button"
              aria-label={`Close ${name}`}
              onClick={(event) => {
                // Without this the click would also select the tab being closed.
                event.stopPropagation();
                onClose(file.path);
              }}
            >
              ×
            </b>
          </button>
        );
      })}
      {crumbs && (
        <span className="crumbs">
          {crumbs.project} › {crumbs.file}
          {crumbs.symbol && (
            <>
              {" › "}
              <b>{crumbs.symbol}</b>
            </>
          )}
        </span>
      )}
    </div>
  );
}
