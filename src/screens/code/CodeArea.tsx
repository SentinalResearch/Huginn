/**
 * Code screen: the view in the middle (mockup `section#v-code > .code > .page`): one or more
 * editor groups, each with its file tabs over its editor, and the mentor's quiet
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
import { Icon, PaneDropTarget, SplitView, trackPaneDrag } from "../../modules/ui_kit";
import type { OpenFilesHandle } from "./useOpenFiles";
import type { MentorNoteState } from "./useMentorNote";
import { type DebuggerHandle, StepBar, type StopsHandle } from "../../modules/debugger";
import type { NavigationHandle } from "./useNavigation";
import { NoFile } from "./EmptyStates";

/** The SplitView name of the editor groups (keeps tab drags off the terminal's panes). */
const EDITOR_VIEW = "editor";

/** What the code view shows. */
export interface CodeAreaProps {
  active: boolean;
  theme: "light" | "dark";
  files: OpenFilesHandle;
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
  /** Stepping through a program: the step bar, and the paused line in the file it is in. */
  debugger: DebuggerHandle;
  /** The "stop here" dots of the project's Python files. */
  stops: StopsHandle;
  /** Opens the Mentor with a question waiting in its box. */
  onAskAbout: (question: string) => void;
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
          <StepBar debugger={props.debugger} onAsk={props.onAskAbout} />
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

/** True while a program is stepped through, so its line is marked; once it has ended nothing is about to run. */
function isStepping({ phase }: DebuggerHandle): boolean {
  return phase.name === "paused" || phase.name === "running";
}

/** The dots of one file, in the editor's terms. */
function dotsOf({ stops, toggle, moved }: StopsHandle, file: { path: string; text: string }) {
  return { lines: stops[file.path] ?? [], onToggle: (line: number) => toggle(file.path, file.text, line), onMoved: (lines: number[]) => moved(file.path, lines) };
}

/** Longest note after a line of code, in characters; Values shows the rest. */
const LONGEST_NOTE = 60;

/** What the last line changed, short enough to stand beside it. */
function shortNote({ line, text }: { line: number; text: string }) {
  return { line, text: text.length > LONGEST_NOTE ? `${text.slice(0, LONGEST_NOTE - 1)}…` : text };
}

/** One editor group: its tabs, then the editor for its file in front. */
function GroupPane(props: CodeAreaProps & { group: EditorGroup; onTabPointerDown: (path: string, event: PointerEvent<HTMLButtonElement>) => void }) {
  const { group, files, theme, failuresOf, onSaved } = props;
  const focused = group.id === files.groups.focusedId;
  const current = files.tabs.files.find((f) => f.path === group.activePath);
  const tabFiles = group.paths.flatMap((path) => files.tabs.files.find((f) => f.path === path) ?? []);
  return (
    <>
      {tabFiles.length > 0 && (
        <EditorTabs
          files={tabFiles}
          activePath={group.activePath}
          onSelect={(path) => files.selectTab(path, group.id)}
          onClose={(path) => void files.closeTab(path, group.id)}
          failuresOf={failuresOf}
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
            stops={current.path.endsWith(".py") ? dotsOf(props.stops, current) : null}
            pausedLine={props.debugger.pause?.path === current.path && isStepping(props.debugger) ? props.debugger.pause.line : null}
            lineNote={props.debugger.pause?.ran?.path === current.path && isStepping(props.debugger) ? shortNote(props.debugger.pause.ran) : null}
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
        <Icon name="arrowLeft" />
      </button>
      <button className="tib" title="Forward (⌃⇧-)" aria-label="Forward" disabled={!navigation.canGoForward} onClick={() => navigation.goForward()}>
        <Icon name="arrowRight" />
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
        <Icon name="split" />
      </button>
    </>
  );
}
