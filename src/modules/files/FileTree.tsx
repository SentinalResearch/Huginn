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
 * Reads folders lazily: a folder's contents are only fetched when the person expands it, so
 * large projects open instantly. Git markers and "later" labels come in as functions, which
 * keeps this module independent of the `git` and `project_space` modules (the Code screen
 * connects them). Used by the Code screen's Files panel.
 */
import { KeyboardEvent, useEffect, useState } from "react";
import { DirEntry, listDir } from "./api";
import { fileBadge, isHiddenName, isIgnoredFolder } from "./paths";
import "./files.css";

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

/** The whole tree: lists the root folder and draws each item. */
export function FileTree(props: FileTreeProps) {
  return (
    <ul className="ftl" id="tvF" role="tree" aria-label="Project files">
      <FolderContents folderPath={props.rootPath} depth={0} {...props} />
    </ul>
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
      .then((result) => !stale && setEntries(result.filter((entry) => !isHiddenName(entry.name))))
      .catch((message) => !stale && setError(String(message)));
    return () => {
      stale = true;
    };
  }, [props.folderPath, props.refreshSignal]);

  if (error) return <li className="tree-error">{error}</li>;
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
  const indent = { paddingLeft: indentFor(depth) };

  if (entry.isDir && isIgnoredFolder(entry.name)) {
    return (
      <li className="ign" style={indent} title={`${entry.name} holds tool files, not your code`}>
        <span className="fi">··</span>
        {entry.name}
      </li>
    );
  }

  const marker = props.statusOf(entry);
  const activate = () => (entry.isDir ? setExpanded(!expanded) : props.onOpenFile(entry.path));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate();
    }
  };

  if (entry.isDir) {
    return (
      <>
        <li className="dir" style={indent} role="treeitem" aria-expanded={expanded} tabIndex={0} onClick={activate} onKeyDown={onKeyDown}>
          <span className="car">{expanded ? "▾" : "▸"}</span>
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
    <li className={classes} style={indent} role="treeitem" tabIndex={0} title={entry.path} onClick={activate} onKeyDown={onKeyDown}>
      <span className="fi">{fileBadge(entry.name).label}</span>
      {entry.name}
      {marker ? <em>{marker}</em> : later && <small>{later}</small>}
    </li>
  );
}
