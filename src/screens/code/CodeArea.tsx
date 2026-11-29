/**
 * Code screen: the view in the middle (mockup `section#v-code > .code > .page`): the file tabs
 * with their crumbs, the editor under them, and the mentor's quiet nudge at the top right.
 *
 * The section moves its edges by the `--lw/--rw/--bw` variables (see usePanels.ts), so the
 * editor makes room for the panels. Display only: CodeScreen.tsx passes everything in.
 */
import { CodeEditor, EditorTabs } from "../../modules/editor";
import type { EditorSettings } from "../../modules/editor";
import type { OpenFilesHandle } from "./useOpenFiles";
import type { MentorNoteState } from "./useMentorNote";
import { NoFile } from "./EmptyStates";

/** What the code view shows. */
export interface CodeAreaProps {
  active: boolean;
  theme: "light" | "dark";
  projectName: string;
  files: OpenFilesHandle;
  /** The function or class around the cursor, for the crumbs. */
  symbol: string | null;
  failuresOf: (path: string) => number;
  onCursor: (line: number, column: number) => void;
  /** Called after ⌘S inside the editor saved the file. */
  onSaved: () => void;
  note: MentorNoteState;
  onOpenMentor: () => void;
  /** Font size, tab size and word wrap for the editor. */
  editorSettings: EditorSettings;
}

/** The middle of the Code screen. */
export function CodeArea({ active, theme, projectName, files, symbol, failuresOf, onCursor, onSaved, note, onOpenMentor, editorSettings }: CodeAreaProps) {
  const current = files.current;
  const name = current ? current.path.slice(current.path.lastIndexOf("/") + 1) : "";
  return (
    <section className={`view${active ? " on" : ""}`} id="v-code" aria-hidden={!active}>
      <div className="code">
        <div className="page">
          {files.tabs.files.length > 0 && (
            <EditorTabs
              files={files.tabs.files}
              activePath={files.tabs.activePath}
              onSelect={(path) => void files.openFile(path)}
              onClose={(path) => void files.closeTab(path)}
              failuresOf={failuresOf}
              crumbs={current ? { project: projectName, file: name, symbol } : null}
            />
          )}
          <div className="cs-editor">
            {current ? (
              <CodeEditor
                path={current.path}
                text={current.text}
                theme={theme}
                onChange={(text) => files.edit(current.path, text)}
                onSave={async (text) => (await files.saveFile(current.path, text)) && onSaved()}
                onCursorChange={onCursor}
                baseText={files.baseTextOf(current.path)}
                reveal={files.reveal}
                settings={editorSettings}
              />
            ) : (
              <NoFile />
            )}
          </div>
        </div>
      </div>
      <button
        className={`nudge${note.nudge ? " on" : ""}`}
        id="nudge"
        tabIndex={note.nudge ? 0 : -1}
        aria-hidden={!note.nudge}
        onClick={onOpenMentor}
      >
        <span className="nd" />
        {note.note}
        <span className="go">→</span>
      </button>
    </section>
  );
}
