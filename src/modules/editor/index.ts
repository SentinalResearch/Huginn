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
export { EditorSettingsSection } from "./EditorSettingsSection";
export type { EditorSettingsSectionProps } from "./EditorSettingsSection";
export { useEditorSettings } from "./useEditorSettings";
export type { EditorSettingsHandle } from "./useEditorSettings";
export { DEFAULT_EDITOR_SETTINGS, FONT_SIZES, TAB_SIZES, ZOOMS, loadEditorSettings, nextZoom, saveEditorSettings } from "./editorSettings";
export type { EditorSettings } from "./editorSettings";
export { EMPTY_EDITOR_GROUPS, editorGroupsReducer, focusedGroup, groupsShowing, openPaths, restoreGroups } from "./editorGroups";
export type { EditorGroup, EditorGroupsAction, EditorGroupsState } from "./editorGroups";
export { EMPTY_HISTORY, JUMP_LINES, canGoBack, canGoForward, forgetFile, recordPlace, stepHistory } from "./navigationHistory";
export type { CodePlace, NavigationHistory } from "./navigationHistory";
