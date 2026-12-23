/**
 * Code screen: the view in the middle (mockup `section#v-code > .code > .page`): one or more
 * editor groups, each with its file tabs and crumbs over its editor, and the mentor's quiet
 * nudge at the top right.
 *
 * With one group it looks exactly like the mockup. Split (⌘\, or the split button at the end
 * of the tab row) and the groups sit side by side or one above the other, drawn by ui_kit's
 * SplitView with a draggable divider between them. A tab can be dragged onto another group
 * (into it) or onto an edge of any group (a new group there).
 *
 * The section moves its edges by the `--lw/--rw/--bw` variables (see usePanels.ts), so the
 * editor makes room for the panels. Display only: CodeScreen.tsx passes everything in.
 */
import { PointerEvent, useState } from "react";
import { CodeEditor, EditorGroup, EditorTabs } from "../../modules/editor";
import type { EditorSettings } from "../../modules/editor";
import { PaneDropTarget, SplitView, trackPaneDrag } from "../../modules/ui_kit";
import type { OpenFilesHandle } from "./useOpenFiles";
import type { MentorNoteState } from "./useMentorNote";
import type { NavigationHandle } from "./useNavigation";
import { NoFile } from "./EmptyStates";

/** The SplitView name of the editor groups (keeps tab drags off the terminal's panes). */
const EDITOR_VIEW = "editor";

/** What the code view shows. */
export interface CodeAreaProps {
  active: boolean;
  theme: "light" | "dark";
  projectName: string;
  files: OpenFilesHandle;
  /** The function or class around the cursor in the focused group, for its crumbs. */
  symbol: string | null;
  failuresOf: (path: string) => number;
  /** The cursor moved in a group's editor (1-based line and column). */
  onCursor: (groupId: string, path: string, line: number, column: number) => void;
  /** The person clicked or tabbed into a group's editor, where the cursor is at that line and column. */
  onFocusEditor: (groupId: string, path: string, line: number, column: number) => void;
  /** Called after ⌘S inside the editor saved the file. */
  onSaved: () => void;
  note: MentorNoteState;
  onOpenMentor: () => void;
  /** Back and Forward through the places visited. */
  navigation: NavigationHandle;
  /** Font size, tab size and word wrap for the editor. */
  editorSettings: EditorSettings;
}

/** The middle of the Code screen. */
export function CodeArea(props: CodeAreaProps) {
  const { active, files, note, onOpenMentor } = props;
  const [dropTarget, setDropTarget] = useState<PaneDropTarget | null>(null);
  const { groups } = files.groups;
  const several = Object.keys(groups).length > 1;

  /** A press on a tab may become a drag to another group (or a new one on an edge). */
  const startTabDrag = (groupId: string) => (path: string, event: PointerEvent<HTMLButtonElement>) =>
    trackPaneDrag(event.nativeEvent, EDITOR_VIEW, {
      onHover: setDropTarget,
      onDrop: (target) => target && files.moveTab(path, groupId, target.paneId, target.side),
    });

  return (
    <section className={`view${active ? " on" : ""}`} id="v-code" aria-hidden={!active}>
      <div className="code">
        <div className="page">
          <SplitView
            name={EDITOR_VIEW}
            layout={files.groups.layout}
            onResize={files.resizeGroups}
            dropTarget={dropTarget}
            // With several groups, the ones not in use are drawn quieter (codeScreen.css).
            paneClassName={(id) => (several && id !== files.groups.focusedId ? "cs-group unfocused" : "cs-group")}
            renderPane={(id) =>
              groups[id] && <GroupPane {...props} group={groups[id]} onTabPointerDown={startTabDrag(id)} />
            }
          />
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

/** One editor group: its tabs and crumbs, then the editor for its file in front. */
function GroupPane(props: CodeAreaProps & { group: EditorGroup; onTabPointerDown: (path: string, event: PointerEvent<HTMLButtonElement>) => void }) {
  const { group, files, theme, projectName, symbol, failuresOf, onSaved } = props;
  const focused = group.id === files.groups.focusedId;
  const current = files.tabs.files.find((f) => f.path === group.activePath);
  const tabFiles = group.paths.flatMap((path) => files.tabs.files.find((f) => f.path === path) ?? []);
  const name = current ? current.path.slice(current.path.lastIndexOf("/") + 1) : "";
  return (
    <>
      {tabFiles.length > 0 && (
        <EditorTabs
          files={tabFiles}
          activePath={group.activePath}
          onSelect={(path) => files.selectTab(path, group.id)}
          onClose={(path) => void files.closeTab(path, group.id)}
          failuresOf={failuresOf}
          crumbs={current ? { project: projectName, file: name, symbol: focused ? symbol : null } : null}
          onTabPointerDown={props.onTabPointerDown}
          actions={<GroupActions {...props} />}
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
            onCursorChange={(line, column) => props.onCursor(group.id, current.path, line, column)}
            onFocus={(line, column) => props.onFocusEditor(group.id, current.path, line, column)}
            focusOnMount={focused}
            baseText={files.baseTextOf(current.path)}
            // Only the focused group scrolls to a revealed line, even when both show the file.
            reveal={focused ? files.reveal : null}
            settings={props.editorSettings}
          />
        ) : (
          <NoFile />
        )}
      </div>
    </>
  );
}

/** Back, Forward and Split, at the end of a group's tab row. Back and Forward act on the whole editor. */
function GroupActions({ navigation, files, group }: CodeAreaProps & { group: EditorGroup }) {
  return (
    <>
      <button className="tib" title="Back (⌃-)" aria-label="Back" disabled={!navigation.canGoBack} onClick={() => navigation.goBack()}>
        <svg viewBox="0 0 16 16"><path d="M10 3.5L5.5 8l4.5 4.5" /></svg>
      </button>
      <button className="tib" title="Forward (⌃⇧-)" aria-label="Forward" disabled={!navigation.canGoForward} onClick={() => navigation.goForward()}>
        <svg viewBox="0 0 16 16"><path d="M6 3.5l4.5 4.5L6 12.5" /></svg>
      </button>
      <button
        className="tib"
        title="Split editor (⌘\) · ⌥-click: split down"
        aria-label="Split editor"
        onClick={(event) => {
          files.focusGroup(group.id);
          files.splitGroup(event.altKey ? "bottom" : "right");
        }}
      >
        <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M8 3v10" /></svg>
      </button>
    </>
  );
}
