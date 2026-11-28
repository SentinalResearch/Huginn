/**
 * Code screen: what the file tree's name field and right-click menu do (files module's
 * `TreeActions`): new file, new folder, rename, move to Trash, reveal in Finder, open in terminal.
 *
 * Each action refreshes the tree and git markers afterwards and keeps the open tabs right:
 * a new file opens in a tab; a renamed or trashed file's tab closes (asking first if it has
 * unsaved changes) and a renamed file reopens under its new name. Nothing is ever overwritten,
 * and nothing is deleted for good: "Move to Trash" asks, and the Trash can put it back.
 */
import { useMemo } from "react";
import { ask, message } from "@tauri-apps/plugin-dialog";
import { DirEntry, TreeActions, createDir, readFile, renamePath, revealInFinder, trashPath, writeFile, isInside } from "../../modules/files";
import type { OpenFilesHandle } from "./useOpenFiles";

/** What the hook needs from the screen. */
export interface TreeActionsInput {
  /** Re-reads git status and the tree; resolves when done. */
  refresh: () => Promise<unknown>;
  files: OpenFilesHandle;
  /** Opens the terminal in a folder (types `cd '<folder>'`). */
  openInTerminal: (folder: string) => void;
}

/**
 * Tells the person an action failed, in a small macOS alert. Before, failures only went to the
 * developer console, so a Trash or Reveal that did nothing gave no clue why.
 */
function showFailure(error: unknown): void {
  void message(String(error), { title: "That didn't work", kind: "error" });
}

/** Joins a folder and a name typed in the tree ("utils/helpers.py" allowed). */
function join(folder: string, name: string): string {
  return `${folder.replace(/\/+$/, "")}/${name}`;
}

/** The tree's actions for the Code screen. */
export function useTreeActions({ refresh, files, openInTerminal }: TreeActionsInput): TreeActions {
  return useMemo<TreeActions>(() => {
    /** Closes every open tab inside `path` (the file itself, or anything in a folder), asking about unsaved ones. */
    const closeTabsIn = async (path: string) => {
      for (const file of files.tabs.files.filter((f) => isInside(f.path, path))) await files.closeTab(file.path);
    };

    return {
      create: async (kind, parent, name) => {
        const path = join(parent, name);
        if (kind === "folder") {
          const failure = await createDir(path).then(() => null, String);
          if (failure) return failure;
          await refresh();
          return null;
        }
        if (await readFile(path).then(() => true, () => false)) return `${name} already exists.`;
        const failure = await writeFile(path, "").then(() => null, String);
        if (failure) return failure;
        await refresh();
        await files.openFile(path);
        return null;
      },

      rename: async (entry: DirEntry, name: string) => {
        const target = join(entry.path.slice(0, entry.path.lastIndexOf("/")), name);
        const wasOpen = files.tabs.files.some((f) => f.path === entry.path);
        await closeTabsIn(entry.path);
        const failure = await renamePath(entry.path, target).then(() => null, String);
        if (failure) return failure;
        await refresh();
        if (wasOpen && !entry.isDir) await files.openFile(target);
        return null;
      },

      trash: async (entry: DirEntry) => {
        const sure = await ask(`Move ${entry.name} to the Trash? You can drag it back out of the Trash in Finder.`, {
          title: "Move to Trash",
          kind: "warning",
          okLabel: "Move to Trash",
          cancelLabel: "Cancel",
        });
        if (!sure) return;
        await closeTabsIn(entry.path);
        await trashPath(entry.path).catch(showFailure);
        await refresh();
      },

      reveal: (path) => void revealInFinder(path).catch(showFailure),
      openInTerminal,
    };
  }, [refresh, files, openInTerminal]);
}
