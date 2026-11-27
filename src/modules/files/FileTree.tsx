/**
 * `files` module: the file tree shown in the left sidebar.
 *
 * Reads folders lazily: a folder's contents are only fetched when the person expands it,
 * so large projects open instantly. Git markers come in through `statusOf`, which keeps this
 * module independent of the `git` module (App.tsx connects the two).
 */
import { useEffect, useState } from "react";
import { DirEntry, listDir } from "./api";
import { fileBadge } from "./paths";

/** What the tree needs from its parent. */
export interface FileTreeProps {
  /** Absolute path of the project folder to show. */
  rootPath: string;
  /** The file open in the editor right now, highlighted in the tree. */
  activePath: string | null;
  /** Called when the person clicks a file. */
  onOpenFile: (path: string) => void;
  /** Returns a short marker for a file or folder (for example "M" for modified), or "" for none. */
  statusOf: (entry: DirEntry) => string;
}

/** The whole tree: lists the root folder and draws each item. */
export function FileTree(props: FileTreeProps) {
  return (
    <div className="file-tree" role="tree">
      <FolderContents folderPath={props.rootPath} depth={0} {...props} />
    </div>
  );
}

/** Props for one level of the tree: everything the tree has, plus where we are in it. */
interface LevelProps extends FileTreeProps {
  folderPath: string;
  /** How deep this level is, used for indentation. The root is 0. */
  depth: number;
}

/** Lists one folder and draws its items. Shows an error line if the folder can't be read. */
function FolderContents(props: LevelProps) {
  const [entries, setEntries] = useState<DirEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // If the folder changes before the answer arrives, ignore the old answer.
    let stale = false;
    listDir(props.folderPath)
      .then((result) => !stale && setEntries(result))
      .catch((message) => !stale && setError(String(message)));
    return () => {
      stale = true;
    };
  }, [props.folderPath]);

  if (error) return <div className="tree-error">{error}</div>;
  if (!entries) return null;
  return (
    <>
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
  const { entry, depth } = props;
  const [expanded, setExpanded] = useState(false);
  const marker = props.statusOf(entry);
  // Each level is indented 12px more than its parent; 8px is the base padding.
  const indent = { paddingLeft: 8 + depth * 12 };

  const onClick = () => (entry.isDir ? setExpanded(!expanded) : props.onOpenFile(entry.path));
  const isActive = entry.path === props.activePath;

  return (
    <>
      <div
        role="treeitem"
        aria-expanded={entry.isDir ? expanded : undefined}
        className={`tree-item${isActive ? " active" : ""}${marker ? " changed" : ""}`}
        style={indent}
        onClick={onClick}
        title={entry.path}
      >
        {entry.isDir ? (
          <span className="tree-icon">{expanded ? "▾" : "▸"}</span>
        ) : (
          <span className={`tree-ic ${fileBadge(entry.name).kind}`}>{fileBadge(entry.name).label}</span>
        )}
        <span className="tree-name">{entry.name}</span>
        {marker && <span className="tree-marker">{marker}</span>}
      </div>
      {entry.isDir && expanded && <FolderContents {...props} folderPath={entry.path} depth={depth + 1} />}
    </>
  );
}
