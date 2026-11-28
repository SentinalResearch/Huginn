/**
 * `files` module: state shared by every row of the file tree: which folders are open, the
 * inline name field (new file, new folder, rename) and the right-click menu.
 *
 * It lives in a React context because rows are nested at any depth, and a right-click deep in
 * the tree must be able to open the field in another folder. Used by FileTree.tsx and TreeMenu.tsx.
 */
import { createContext, useContext } from "react";
import type { DirEntry } from "./api";

/** What the inline name field is doing. `parent` is the folder the new item goes in. */
export type Editing =
  | { kind: "file" | "folder"; parent: string }
  | { kind: "rename"; parent: string; target: DirEntry };

/** Where the right-click menu is, and what it was opened on (null: the empty part of the tree). */
export interface MenuAt {
  x: number;
  y: number;
  entry: DirEntry | null;
}

/**
 * What the tree asks its owner to do. The Code screen implements these with the files module's
 * commands, then refreshes the tree and the open tabs. Each `create` / `rename` resolves to an
 * error to show under the field, or null when it worked.
 */
export interface TreeActions {
  /** Creates a file or folder named `name` (may contain "/") inside the folder `parent`. */
  create: (kind: "file" | "folder", parent: string, name: string) => Promise<string | null>;
  /** Renames `entry` to `name` in the same folder. */
  rename: (entry: DirEntry, name: string) => Promise<string | null>;
  /** Moves `entry` to the Trash (after asking). */
  trash: (entry: DirEntry) => Promise<void>;
  /** Shows a path in Finder. */
  reveal: (path: string) => void;
  /** Opens the terminal in a folder (optional). */
  openInTerminal?: (folder: string) => void;
}

/** The shared tree state and the setters rows use. */
export interface TreeState {
  root: string;
  expanded: Set<string>;
  toggle: (folder: string, open?: boolean) => void;
  editing: Editing | null;
  setEditing: (editing: Editing | null) => void;
  menu: MenuAt | null;
  setMenu: (menu: MenuAt | null) => void;
  actions?: TreeActions;
}

/** The context; FileTree provides it. */
export const TreeContext = createContext<TreeState | null>(null);

/** Reads the tree state inside a row. Throws if used outside FileTree (a programming error). */
export function useTree(): TreeState {
  const state = useContext(TreeContext);
  if (!state) throw new Error("useTree must be used inside FileTree");
  return state;
}

/** The folder a path lives in ("/p/src/a.py" → "/p/src"). */
export function folderOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/")) || "/";
}
