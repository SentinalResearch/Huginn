/**
 * `editor` module: public entry point. Other modules import from here only.
 * See README.md in this folder.
 */
export { CodeEditor } from "./CodeEditor";
export type { CodeEditorProps } from "./CodeEditor";
export { EditorTabs } from "./EditorTabs";
export { EMPTY_OPEN_FILES, activeFile, isDirty, openFilesReducer } from "./openFiles";
export type { OpenFile, OpenFilesAction, OpenFilesState } from "./openFiles";
export { languageFor } from "./languages";
export { monaco } from "./monacoSetup";
