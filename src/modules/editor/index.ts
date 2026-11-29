/**
 * `editor` module: public entry point. Other modules import from here only.
 * See README.md in this folder.
 */
export { CodeEditor } from "./CodeEditor";
export type { CodeEditorProps, RevealRequest } from "./CodeEditor";
export { EditorTabs } from "./EditorTabs";
export type { EditorTabsProps, TabCrumbs } from "./EditorTabs";
export { EMPTY_OPEN_FILES, activeFile, diskChangeFor, isDirty, openFilesReducer } from "./openFiles";
export type { DiskChange, OpenFile, OpenFilesAction, OpenFilesState } from "./openFiles";
export { languageFor } from "./languages";
export { enclosingSymbol } from "./enclosingSymbol";
export { lineChanges } from "./lineChanges";
export type { LineChanges } from "./lineChanges";
export { applyLineEdit, disposeModel, modelText, replaceModelText } from "./monacoModels";
export { EDITOR_THEMES, monaco } from "./monacoSetup";
