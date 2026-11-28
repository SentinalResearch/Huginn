/**
 * `git` module: public entry point. Other modules import from here only.
 * See README.md in this folder.
 */
export { gitAhead, gitBranch, gitChanges, gitCommit, gitEnsureRepo, gitHeadText, gitStatus } from "./api";
export type { ChangeKind, EnsureResult, FileChange, FileStatus } from "./api";
export { markerFor, FOLDER_MARKER } from "./markers";
export { ChangesLine } from "./ChangesLine";
export { CommitSheet } from "./CommitSheet";
export type { ChangesLineProps, CommitSheetProps } from "./CommitSheet";
