# editor

The code editor itself: Monaco, the tab row, and the list of open files.

## Why it exists

This is where the person types. The `ghost_text` module adds completions to it, and the Code
screen (src/screens/code) places it under the file tabs, with the mentor able to point at and
change lines through `reveal` and `applyLineEdit`.

## Public interface

From `src/modules/editor` (index.ts):

| Name | What it does |
| --- | --- |
| `CodeEditor` | Monaco for one file, styled as the mockup's `pre.src` (JetBrains Mono 14/28, quiet line numbers, current line in `--hover`). Props: `path`, `text`, optional `settings` (font size, tab size, word wrap), `onChange(text)`, `onSave(text)`, `onCursorChange(line, column)` (also sent once each time another file comes to the front), `theme`, optional `baseText` (text at the last commit, for green/amber gutter marks; `""` = new file, null = unknown), `reveal` (`{ path, line, column?, flash?, id }`: scroll there and flash the line; `flash: false` only moves the cursor), `onFocus(line, column)` (clicked or tabbed into) and `focusOnMount` (default true). Keeps Monaco's model when it unmounts (`keepCurrentModel`), since another editor group may show the same file; the caller disposes closed files' models. ⌘S calls `onSave` with the editor's exact text. Shows ghost text when the ghost_text module is registered. |
| `applyLineEdit(path, text, from, to, newText)` | Replaces lines of a file's Monaco model as one undoable edit; returns the new text. |
| `modelText(path)`, `disposeModel(path)` | The freshest text Monaco holds for a file; forget a closed file's model. |
| `replaceModelText(path, text)` | Puts new text (a file changed on disk, or formatted) into a file's model as one undoable step, replacing only the part that differs (`minimalEdit.ts`) so the cursor stays put. |
| `enclosingSymbol(text, line)` | The Python `def`/`class` around a line, for the header. |
| `lineChanges(base, current)` | Added and modified line numbers, for the gutter marks. |
| `EDITOR_THEMES` | The Monaco theme names (`mentor-light`, `mentor-dark`). |
| `monaco` | The Monaco instance (from `monacoSetup.ts`), for modules that register providers. |
| `EditorSettingsSection` | The Editor part of the Settings page: font size (12 to 20; lines stay twice as tall), tab size (2, 4, 8), word wrap, zoom (80 % to 150 %), format on save. Props: `handle`. |
| `useEditorSettings()` | The settings and `update(changes)`, remembered in localStorage (`learn-editor.editor-settings.v1`). App.tsx holds one copy for Settings and the Code screen. |
| `loadEditorSettings`, `saveEditorSettings`, `DEFAULT_EDITOR_SETTINGS`, `nextZoom` | The settings' rules (editorSettings.ts, pure): unknown saved values fall back to defaults; `nextZoom` steps for ⌘= ⌘- ⌘0. |
| `EditorTabs` | The `.ftabs` row: badge, unsaved dot, failing-test count, ×, and quiet status on the right. Props: `files`, `activePath`, `onSelect(path)`, `onClose(path)`, optional `failuresOf(path)`, `status` (what to show at the right end), `onTabPointerDown(path, event)` (to start dragging a tab to another group) and `actions` (small buttons at the far right: Back, Forward, Split). |
| `editorGroupsReducer`, `EMPTY_EDITOR_GROUPS` | Editor groups, for several files at once: which group shows which tabs, the focused group, and their split layout (ui_kit). Actions: `opened`, `selected`, `closed`, `closedEverywhere`, `split`, `moved` (a dragged tab), `focused`, `resized`, `restored`. Helpers `focusedGroup`, `openPaths`, `groupsShowing`, `restoreGroups(saved, open)`. |
| `recordPlace`, `stepHistory`, `canGoBack`, `canGoForward`, `forgetFile`, `EMPTY_HISTORY` | The Back and Forward history of places (file, line, column, group). A new place is recorded for another file or a jump of more than `JUMP_LINES` (10) lines; small moves update the current place. |
| `openFilesReducer`, `EMPTY_OPEN_FILES` | The tab state and every change it allows: `opened`, `selected`, `edited`, `saved`, `reloaded` (disk text taken), `diskChanged` (disk text recorded, edits kept), `closed`, `closedAll`. |
| `diskChangeFor(file, diskText)` | `"same"`, `"reload"` or `"conflict"`: what a tab should do when its file changed on disk. |
| `activeFile(state)`, `isDirty(file)` | Read helpers for that state. |
| `languageFor(fileName)` | Monaco language id from a file name. |

## Files

- `openFiles.ts`: tab state as a pure reducer. Start here to learn how tabs behave.
- `editorGroups.ts`: editor groups side by side, as a pure reducer over openFiles' files.
- `navigationHistory.ts`: the Back and Forward list, pure.
- `CodeEditor.tsx`: the Monaco component.
- `monacoSetup.ts`: loads Monaco from node_modules (no CDN) and its background worker, and
  defines the `mentor-light` and `mentor-dark` themes from the design tokens
  (src/styles/design/01-tokens.css; keep the two in sync).
- `monacoModels.ts`: reads and edits files' Monaco models outside the visible editor.
- `editorSettings.ts`, `useEditorSettings.ts`, `EditorSettingsSection.tsx`: the person's editor
  settings, how they are kept, and their part of the Settings page.
- `editor.css`: gutter marks, the revealed-line flash, and the tab hover rule.
- `EditorTabs.tsx`: draws the tabs and the status.
- `enclosingSymbol.ts`, `lineChanges.ts`: pure helpers for the header and gutter marks.
- `languages.ts`: file extension to highlighting language.

## Depends on

Monaco (`monaco-editor`, `@monaco-editor/react`), React, the `files` module's `fileBadge`
for tab badges, and the `ui_kit` module's split layout for editor groups. No Tauri calls: reading and saving are done by the caller through `files`.

## Data it owns

In memory: which files are open and their unsaved text. In the window's localStorage: the
editor settings. Nothing is written into the project.

## Example

```tsx
import { useReducer } from "react";
import { CodeEditor, EMPTY_OPEN_FILES, activeFile, openFilesReducer } from "../editor";

const [tabs, dispatch] = useReducer(openFilesReducer, EMPTY_OPEN_FILES);
dispatch({ type: "opened", path: "/p/main.py", text: "print('hi')\n" });
const file = activeFile(tabs);
<CodeEditor path={file.path} text={file.text} theme="light"
  onChange={(text) => dispatch({ type: "edited", path: file.path, text })}
  onSave={(text) => save(file.path, text)} />;
```

## Tests

`openFiles.test.ts`, `minimalEdit.test.ts`, `editorSettings.test.ts`, `editorGroups.test.ts`,
`navigationHistory.test.ts`, `languages.test.ts`, `enclosingSymbol.test.ts` and `lineChanges.test.ts`.

## Many open tabs

`EditorTabs` never squeezes tabs: they keep their width, as many as fit are shown, the front tab
is kept in view, and a "⌄ N" button lists every open file when some don't fit. The status shortens
first.
