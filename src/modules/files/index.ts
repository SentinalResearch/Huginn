/**
 * `files` module: public entry point. Other modules import from here only.
 * See README.md in this folder.
 */
export { FileTree } from "./FileTree";
export type { FileTreeProps } from "./FileTree";
export { QuickOpen } from "./QuickOpen";
export type { QuickCommand, QuickOpenProps } from "./QuickOpen";
export { createDir, listDir, onFilesChanged, pickFolder, readFile, renamePath, revealInFinder, trashPath, unwatchFolder, watchFolder, writeFile } from "./api";
export type { DirEntry } from "./api";
export { listAllFiles } from "./allFiles";
export { FindInFiles } from "./FindInFiles";
export type { FindInFilesProps } from "./FindInFiles";
export { DEFAULT_FIND_OPTIONS, buildPattern, findMatches, replaceMatches } from "./findText";
export type { FindOptions, FindPattern, TextMatch } from "./findText";
export { searchProject } from "./searchProject";
export type { FileMatches, ProjectSearch } from "./searchProject";
export { fuzzyScore, rankByQuery } from "./fuzzy";
export { baseName, fileBadge, isHiddenName, isIgnoredFolder, isInside, relativePath } from "./paths";
export { checkNewFilePath } from "./newName";
export type { TreeActions } from "./treeState";
