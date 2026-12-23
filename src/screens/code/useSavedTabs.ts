/**
 * Code screen: reopens a project the way it was left: the same open files, the same file in
 * front, the same editor groups side by side (their tabs and sizes), the same panels (Files,
 * Terminal, Mentor) and the Terminal's dragged height. Saved per project in the session store
 * (src/modules/sessions) after every change; restored once when the project opens.
 */
import { useEffect, useState } from "react";
import { STATE_KEYS, loadState, saveStateSoon } from "../../modules/sessions";
import type { OpenFilesHandle } from "./useOpenFiles";
import type { PanelName, PanelsHandle } from "./usePanels";

/** What is saved under the "tabs" key. */
interface SavedTabs {
  /** Absolute paths of the open files, in tab order. */
  files: string[];
  /** The file in front, or null. */
  active: string | null;
  panels: Record<PanelName, boolean>;
  /** The Terminal panel's height in px; missing in sessions saved before it could be dragged. */
  terminalHeight?: number;
  /** The editor groups (editor module's EditorGroupsState); missing in sessions saved before editors could be split. */
  groups?: unknown;
}

/** Restores, then keeps saving, the tabs and panels of the project at `root`. */
export function useSavedTabs(root: string, files: OpenFilesHandle, panels: PanelsHandle): void {
  // Saving waits until restoring is done, so the empty start never overwrites the saved tabs.
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    let current = true;
    loadState<SavedTabs>(root, STATE_KEYS.tabs).then(async (saved) => {
      if (saved && Array.isArray(saved.files)) {
        // One at a time, so tabs come back in their old order. A file deleted since is skipped.
        const reopened: string[] = [];
        for (const path of saved.files) if (current && (await files.openFile(path))) reopened.push(path);
        if (current && saved.active) await files.openFile(saved.active);
        // Then share the reopened files out among the saved groups (none: all in one group).
        if (current && saved.groups) files.restoreLayout(saved.groups, reopened);
        for (const name of ["files", "terminal", "mentor"] as PanelName[]) {
          if (current && saved.panels?.[name]) panels.set(name, true);
        }
        if (current && typeof saved.terminalHeight === "number") panels.setTerminalHeight(saved.terminalHeight);
      }
      if (current) setRestored(true);
    });
    return () => {
      current = false;
    };
    // Once per project: the Code screen remounts this for each project.
  }, [root]); // eslint-disable-line react-hooks/exhaustive-deps

  const paths = files.tabs.files.map((f) => f.path);
  const active = files.tabs.activePath;
  const { files: filesOpen, terminal, mentor } = panels.panels;
  const terminalHeight = panels.terminalHeight;
  const groups = files.groups;
  useEffect(() => {
    if (!restored) return;
    const saved: SavedTabs = { files: paths, active, panels: { files: filesOpen, terminal, mentor }, terminalHeight, groups };
    saveStateSoon(root, STATE_KEYS.tabs, saved);
  }, [restored, root, paths.join("\n"), active, filesOpen, terminal, mentor, terminalHeight, groups]); // eslint-disable-line react-hooks/exhaustive-deps
}
