/**
 * Code screen: the two questions asked when a file changed on disk behind an open tab.
 *
 * Kept apart from useOpenFiles.ts so the wording sits in one place and the hook reads as
 * logic. Both use the Tauri dialog plugin's native macOS alert (`ask`), like closing a dirty tab.
 * Called only by useOpenFiles.ts.
 */
import { ask } from "@tauri-apps/plugin-dialog";
import { baseName } from "../../modules/files";

/**
 * Asks what to do when `path` changed on disk while its tab has unsaved edits.
 * Resolves to true for "Reload from disk" (the edits are dropped, ⌘Z brings them back) and
 * false for "Keep my edits" (the next save replaces the newer file on purpose).
 */
export function askReloadOrKeep(path: string): Promise<boolean> {
  return ask(
    `${baseName(path)} was changed outside Huginn, and you have unsaved edits in it. Reload the newer file from disk, or keep your edits?`,
    { title: "File changed on disk", kind: "warning", okLabel: "Reload from disk", cancelLabel: "Keep my edits" },
  );
}

/**
 * Asks before a save would replace a file that changed on disk since the tab last read it
 * (for example a change the watcher has not reported yet). Resolves to true to save anyway.
 */
export function askOverwrite(path: string): Promise<boolean> {
  return ask(
    `${baseName(path)} was changed outside Huginn since you opened it. Saving replaces that newer version with yours.`,
    { title: "File changed on disk", kind: "warning", okLabel: "Save over it", cancelLabel: "Don't save" },
  );
}
