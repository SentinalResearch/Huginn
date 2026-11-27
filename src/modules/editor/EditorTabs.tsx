/**
 * `editor` module: the row of tabs above the editor.
 *
 * Only draws the tabs and reports clicks; the tab state lives in openFiles.ts.
 */
import { OpenFile, isDirty } from "./openFiles";

/** What the tab row needs from its parent. */
export interface EditorTabsProps {
  files: OpenFile[];
  activePath: string | null;
  /** Called when a tab is clicked. */
  onSelect: (path: string) => void;
  /** Called when a tab's × is clicked. */
  onClose: (path: string) => void;
}

/** Draws one tab per open file. A dot means unsaved changes. */
export function EditorTabs({ files, activePath, onSelect, onClose }: EditorTabsProps) {
  return (
    <div className="editor-tabs" role="tablist">
      {files.map((file) => (
        <div
          key={file.path}
          role="tab"
          aria-selected={file.path === activePath}
          className={`editor-tab${file.path === activePath ? " active" : ""}`}
          onClick={() => onSelect(file.path)}
          title={file.path}
        >
          <span>{fileName(file.path)}</span>
          {isDirty(file) && <span className="tab-dirty" aria-label="unsaved">●</span>}
          <button
            className="tab-close"
            aria-label={`Close ${fileName(file.path)}`}
            onClick={(event) => {
              // Stop the click from also selecting the tab we are closing.
              event.stopPropagation();
              onClose(file.path);
            }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

/** Last part of a path. Kept local so this module does not depend on `files`. */
function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}
