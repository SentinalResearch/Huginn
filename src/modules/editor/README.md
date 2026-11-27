# editor

The code editor itself: Monaco, the tab row, and the list of open files.

## Why it exists

This is where the person types. Later, the `ghost_text` and `mentor` modules will add
completions and inline comments to this editor. For milestone 1 it edits and saves files.

## Public interface

From `src/modules/editor` (index.ts):

| Name | What it does |
| --- | --- |
| `CodeEditor` | Monaco for one file. Props: `path`, `text`, `onChange(text)`, `onSave(text)`, `onCursorChange(line, column)`, `theme`. ⌘S calls `onSave` with the editor's exact text. Shows ghost text when the ghost_text module is registered. |
| `monaco` | The Monaco instance (from `monacoSetup.ts`), for modules that register providers. |
| `EditorTabs` | Tab row. Props: `files`, `activePath`, `onSelect(path)`, `onClose(path)`. |
| `openFilesReducer`, `EMPTY_OPEN_FILES` | The tab state and every change it allows: `opened`, `selected`, `edited`, `saved`, `closed`, `closedAll`. |
| `activeFile(state)`, `isDirty(file)` | Read helpers for that state. |
| `languageFor(fileName)` | Monaco language id from a file name. |

## Files

- `openFiles.ts`: tab state as a pure reducer. Start here to learn how tabs behave.
- `CodeEditor.tsx`: the Monaco component.
- `monacoSetup.ts`: loads Monaco from node_modules (no CDN) and its background worker, and
  defines the `xcode-light` and `xcode-dark` themes from the Mentor editor mockup.
- `EditorTabs.tsx`: draws the tabs.
- `languages.ts`: file extension to highlighting language.

## Depends on

Monaco (`monaco-editor`, `@monaco-editor/react`) and React. No Tauri calls: reading and saving
are done by the caller through the `files` module.

## Data it owns

Only in memory: which files are open and their unsaved text. Nothing is stored on disk.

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

`openFiles.test.ts` and `languages.test.ts`.
