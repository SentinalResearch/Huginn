/**
 * `git` module: public entry point. Other modules import from here only.
 * See README.md in this folder.
 */
export { gitBranch, gitStatus } from "./api";
export type { ChangeKind, FileStatus } from "./api";
export { markerFor, FOLDER_MARKER } from "./markers";
export { ChangesLine, CommitSheet } from "./CommitSheet";
export type { ChangesLineProps, CommitSheetProps } from "./CommitSheet";
