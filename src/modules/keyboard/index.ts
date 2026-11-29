/**
 * `keyboard` module: public entry point. Other modules import from here only.
 * See README.md in this folder.
 */
export { ShortcutsSection } from "./ShortcutsSection";
export type { ShortcutsSectionProps } from "./ShortcutsSection";
export { useShortcuts } from "./useShortcuts";
export type { ShortcutsHandle } from "./useShortcuts";
export { CODE_ACTIONS, FIXED_SHORTCUTS, actionFor, bindingsFrom, conflictFor } from "./shortcuts";
export type { CodeAction, ShortcutBindings } from "./shortcuts";
export { combo, comboFromEvent, formatCombo, sameCombo } from "./keys";
export type { KeyCombo } from "./keys";
export { isRecordingShortcut } from "./recording";
