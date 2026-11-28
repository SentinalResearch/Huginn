/**
 * `ghost_text` module: public entry point. Other modules import from here only.
 * See README.md in this folder.
 */
export { registerGhostText } from "./registerGhostText";
export type { GhostLevel, GhostTextDeps } from "./registerGhostText";
export type { HintMessage } from "./ghostText";
export { effectiveLevel } from "./ghostText";
