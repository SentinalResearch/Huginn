/**
 * `keyboard` module: whether the Settings page is waiting for the person to press a new
 * shortcut right now.
 *
 * GLOBAL STATE, ON PURPOSE. While a new shortcut is being recorded, the app's own key handlers
 * (App.tsx's ⌘P ⌘M ⌘N ⌘O, the zoom keys) must not act on the keys pressed, or pressing ⌘N to
 * try it would jump to the Start screen. Those handlers run before the Settings page's (they
 * were registered first), so they ask `isRecordingShortcut()` and stand back. A plain module
 * variable is the simplest way to share this one flag; it is set only by ShortcutsSection.tsx.
 */

/** True while ShortcutsSection waits for a key press. */
let recording = false;

/** Called by ShortcutsSection when it starts (true) or stops (false) waiting for a key. */
export function setRecordingShortcut(on: boolean): void {
  recording = on;
}

/** True while a new shortcut is being recorded: key handlers should ignore the key. */
export function isRecordingShortcut(): boolean {
  return recording;
}
