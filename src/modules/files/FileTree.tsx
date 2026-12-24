/**
 * `files` module: the project's file tree in the Files panel, drawn as the mockup's list
 * (`ul.ftl#tvF` in docs/design/mentor-editor.html):
 *
 *   ▾ tests              •      a folder with changes inside gets a small green dot
 *       py test_habits.py   U
 *     py habits.py          M   git letters: M modified, U new to git (quiet colours)
 *     py streaks.py     later   planned for a later milestone (greyed, from `laterOf`)
 *     ·· .venv                  tool folders are greyed and stay closed
 *
 * Like Zed: new files and folders, and renames, are typed straight into the tree where the item
 * will appear (NameField.tsx), and right-click opens a menu of file actions (TreeMenu.tsx).
 * The shared state (open folders, the name field, the menu) is in treeState.ts.
 *
 * Reads folders lazily: a folder's contents are only fetched when it is opened. Git markers and
 * "later" labels come in as functions, which keeps this module independent of the `git` and
 * `project_space` modules (the Code screen connects them). Used by the Code screen's Files panel.
 */
import { KeyboardEvent, MouseEvent, useCallback, useEffect, useMemo, useState } from "react";
import { DirEntry, listDir } from "./api";
import { isHiddenName, isIgnoredFolder } from "./paths";
import { NameField } from "./NameField";
import { TreeMenu } from "./TreeMenu";
import { Editing, MenuAt, TreeActions, TreeContext, TreeState, useTree } from "./treeState";
import "./files.css";
import { FileIcon, Icon } from "../ui_kit";

/** What the tree needs from its parent. */
export interface FileTreeProps {
  /** Absolute path of the project folder to show. */
  rootPath: string;
  /** The file open in the editor right now, highlighted in the tree. */
  activePath: string | null;
  /** Called when the person clicks a file. */
  onOpenFile: (path: string) => void;
  /**
   * Returns a short git marker for a file or folder: a letter ("M", "U", "D", "R", "!") for a
   * changed file, "•" for a folder with changes inside, or "" for none.
   */
  statusOf: (entry: DirEntry) => string;
  /** Returns a small grey label for a file planned for later (e.g. "later"), or "" for none. */
  laterOf?: (path: string) => string;
  /** Increases when files may have appeared or gone (after a save or commit): re-read open folders. */
  refreshSignal?: number;
  /** File actions for the name field and right-click menu; without them, only copying works. */
  actions?: TreeActions;
  /** A new `id` starts typing a new file or folder at the top of the project ("+" button, commands). */
  newItemSignal?: { kind: "file" | "folder"; id: number };
}

/** The marker the git module gives a folder with changes inside; drawn as a dot, not text. */
const FOLDER_DOT = "•";

/** Left padding of a row (px): 8 at the top level, 20 more per level (the mockup's `.in` is 28). */
function indentFor(depth: number): number {
  return 8 + depth * 20;
}

/** The colour class for a git letter, as in the mockup: g-m amber, g-a green, g-u grey. */
function gitClass(marker: string): string {
  if (marker === "A") return "g-a";
  if (marker === "U") return "g-u";
  return marker && marker !== FOLDER_DOT ? "g-m" : "";
}

/** The whole tree, with its shared state. Right-click on empty space offers "new" items. */
export function FileTree(props: FileTreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);

  const toggle = useCallback((folder: string, open?: boolean) => {
    setExpanded((now) => {
      const next = new Set(now);
      if (open ?? !next.has(folder)) next.add(folder);
      else next.delete(folder);
      return next;
    });
  }, []);

  // The "+" button and the quick-open commands: a name field at the top of the project.
  useEffect(() => {
    if (props.newItemSignal) setEditing({ kind: props.newItemSignal.kind, parent: props.rootPath });
  }, [props.newItemSignal?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const state = useMemo<TreeState>(
    () => ({ root: props.rootPath, expanded, toggle, editing, setEditing, menu, setMenu, actions: props.actions }),
    [props.rootPath, expanded, toggle, editing, menu, props.actions],
  );

  const onEmptyRightClick = (event: MouseEvent) => {
    if (event.target !== event.currentTarget) return; // Rows handle their own right-click.
    event.preventDefault();
    setMenu({ x: event.clientX, y: event.clientY, entry: null });
  };

  return (
    <TreeContext.Provider value={state}>
      <ul className="ftl" id="tvF" role="tree" aria-label="Project files" onContextMenu={onEmptyRightClick}>
        <FolderContents folderPath={props.rootPath} depth={0} {...props} />
      </ul>
      <TreeMenu />
    </TreeContext.Provider>
  );
}

/** Props for one level of the tree: everything the tree has, plus where we are in it. */
interface LevelProps extends FileTreeProps {
  folderPath: string;
  /** How deep this level is, used for indentation. The root is 0. */
  depth: number;
}

/** Lists one folder and draws its items, with the name field first when it belongs here. */
function FolderContents(props: LevelProps) {
  const tree = useTree();
  const [entries, setEntries] = useState<DirEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // If the folder changes before the answer arrives, ignore the old answer.
    let stale = false;
    listDir(props.folderPath)
      .then((result) => !stale && setEntries(result.filter((entry) => !isHiddenName(entry.name))))
      .catch((message) => !stale && setError(String(message)));
    return () => {
      stale = true;
    };
  }, [props.folderPath, props.refreshSignal]);

  const editingHere = tree.editing && tree.editing.kind !== "rename" && tree.editing.parent === props.folderPath ? tree.editing : null;
  if (error) return <li className="tree-error">{error}</li>;
  if (!entries) return editingHere ? <NameField editing={editingHere} indent={indentFor(props.depth)} /> : null;
  return (
    <>
      {editingHere && <NameField editing={editingHere} indent={indentFor(props.depth)} />}
      {entries.map((entry) => (
        // `entry` must come after the spread: when this level sits inside a folder, `props`
        // still carries that folder's own `entry`, which would otherwise replace this one.
        <TreeItem key={entry.path} {...props} entry={entry} />
      ))}
    </>
  );
}

/** One file or folder row. Folders toggle open and closed; files open in the editor. */
function TreeItem(props: LevelProps & { entry: DirEntry }) {
  const tree = useTree();
  const { entry, depth } = props;
  const expanded = tree.expanded.has(entry.path);
  const indent = { paddingLeft: indentFor(depth) };

  if (tree.editing?.kind === "rename" && tree.editing.target.path === entry.path) {
    return <NameField editing={tree.editing} indent={indentFor(depth)} />;
  }

  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    tree.setMenu({ x: event.clientX, y: event.clientY, entry });
  };

  if (entry.isDir && isIgnoredFolder(entry.name)) {
    return (
      <li className="ign" style={indent} title={`${entry.name} holds tool files, not your code`} onContextMenu={onContextMenu}>
        <span className="fi">··</span>
        {entry.name}
      </li>
    );
  }

  const marker = props.statusOf(entry);
  const activate = () => (entry.isDir ? tree.toggle(entry.path) : props.onOpenFile(entry.path));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate();
    }
  };

  if (entry.isDir) {
    return (
      <>
        <li className="dir" style={indent} role="treeitem" aria-expanded={expanded} tabIndex={0} onClick={activate} onKeyDown={onKeyDown} onContextMenu={onContextMenu}>
          <span className="car"><Icon name={expanded ? "chevronDown" : "chevronRight"} /></span>
          {entry.name}
          {marker === FOLDER_DOT && <i className="gd" aria-label="has changes" />}
        </li>
        {expanded && <FolderContents {...props} folderPath={entry.path} depth={depth + 1} />}
      </>
    );
  }

  const later = props.laterOf?.(entry.path) ?? "";
  const classes = [gitClass(marker), later ? "later" : "", entry.path === props.activePath ? "sel" : ""].filter(Boolean).join(" ");
  return (
    <li className={classes} style={indent} role="treeitem" tabIndex={0} title={entry.path} onClick={activate} onKeyDown={onKeyDown} onContextMenu={onContextMenu}>
      <FileIcon name={entry.name} />
      {entry.name}
      {marker ? <em>{marker}</em> : later && <small>{later}</small>}
    </li>
  );
}
