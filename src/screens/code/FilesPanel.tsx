/**
 * Code screen: the Files panel docked on the left (mockup `aside.sheet.ftree#ftree`):
 *
 *   habit-tracker              +  ⎇ main     "+" starts a new file, typed right in the tree
 *   [ Folders | Milestones ]
 *   ▾ tests …                     the tree (files module's FileTree), or files grouped by plan
 *   ● 3 changes +34 −2   Commit…  the git module's ChangesLine, which opens the Commit page
 *
 * "Milestones" groups the plan's files: Now · current milestone, Done · each finished one,
 * Later (tagged M3, M4). The screen passes git markers and the plan in; this file only lays out.
 */
import { useEffect, useState } from "react";
import { DirEntry, FileTree, TreeActions, fileBadge } from "../../modules/files";
import { ChangesLine } from "../../modules/git";
import type { Plan } from "../../modules/project_space";
import { FileGroup, milestoneGroups } from "./milestoneGroups";

/** What the Files panel needs. */
export interface FilesPanelProps {
  open: boolean;
  root: string;
  projectName: string;
  branch: string | null;
  /** Commits not pushed yet, shown as "↑1" after the branch; 0 shows nothing. */
  ahead?: number;
  plan: Plan | null;
  activePath: string | null;
  /** Opens a file; `planned` is true for a plan file that may not exist yet. */
  onOpenFile: (path: string, planned?: boolean) => void;
  /** The git marker of a tree entry ("M", "U", "•" or ""). */
  statusOf: (entry: DirEntry) => string;
  /** The small grey label for a later file ("later"), or "". */
  laterOf: (path: string) => string;
  /** Pass to FileTree: re-read folders when it changes. */
  treeSignal: number;
  onOpenCommit: () => void;
  /** New file / folder, rename, trash, reveal, open in terminal: used by the tree's name field and right-click menu. */
  actions: TreeActions;
  /** A new value starts typing a new file at the top of the tree (quick open's "New file…"). */
  newFileSignal: number;
}

/** The Files panel. */
export function FilesPanel(props: FilesPanelProps) {
  const [view, setView] = useState<"folders" | "milestones">("folders");
  // "+" and quick open's "New file…" both ask the tree for a name field at the top. The first
  // value of the screen's signal is not a request; later values are.
  const [newItem, setNewItem] = useState<{ kind: "file" | "folder"; id: number } | undefined>();
  const [firstSignal] = useState(props.newFileSignal);
  useEffect(() => {
    if (props.newFileSignal !== firstSignal) setNewItem({ kind: "file", id: Date.now() });
  }, [props.newFileSignal, firstSignal]);
  return (
    <aside className={`sheet ftree${props.open ? " on" : ""}${view === "milestones" ? " mview" : ""}`} id="ftree" aria-label="Files" aria-hidden={!props.open}>
      <div className="fth">
        <b>{props.projectName}</b>
        <span className="tv" id="tv" role="group" aria-label="Show files by">
          <button className={view === "folders" ? "on" : ""} title="Folders" aria-pressed={view === "folders"} onClick={() => setView("folders")}>
            Folders
          </button>
          <button className={view === "milestones" ? "on" : ""} title="By milestone" aria-pressed={view === "milestones"} onClick={() => setView("milestones")}>
            Milestones
          </button>
        </span>
        <button className="tib addf" title="New file" aria-label="New file" onClick={() => setNewItem({ kind: "file", id: Date.now() })}>
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M8 3.5v9M3.5 8h9" />
          </svg>
        </button>
        {props.branch && <BranchLabel branch={props.branch} ahead={props.ahead ?? 0} />}
      </div>
      <FileTree
        rootPath={props.root}
        activePath={props.activePath}
        onOpenFile={(path) => props.onOpenFile(path)}
        statusOf={props.statusOf}
        laterOf={props.laterOf}
        refreshSignal={props.treeSignal}
        actions={props.actions}
        newItemSignal={newItem}
      />
      <MilestoneList {...props} />
      <ChangesLine root={props.root} onOpen={props.onOpenCommit} />
    </aside>
  );
}

/** The branch name with the mockup's branch icon. Switching branches is not offered yet. */
function BranchLabel({ branch, ahead }: { branch: string; ahead: number }) {
  return (
    <span className="branch" title={ahead ? `On branch ${branch}, ${ahead} commit${ahead === 1 ? "" : "s"} not pushed` : `On branch ${branch}`}>
      <svg viewBox="0 0 16 16" aria-hidden>
        <circle cx="5" cy="4" r="1.5" />
        <circle cx="5" cy="12" r="1.5" />
        <circle cx="11" cy="6" r="1.5" />
        <path d="M5 5.5v5M11 7.5c0 2.5-6 2-6 3" />
      </svg>
      {branch}
      {ahead > 0 && <span>↑{ahead}</span>}
    </span>
  );
}

/** The Milestones view (`ul.ftl.msv#tvM`): the plan's files under Now, Done and Later. */
function MilestoneList({ plan, root, activePath, onOpenFile, statusOf }: FilesPanelProps) {
  const groups: FileGroup[] = plan ? milestoneGroups(plan) : [];
  const absolute = (path: string) => `${root.replace(/\/+$/, "")}/${path}`;
  return (
    <ul className="ftl msv" id="tvM" aria-label="Files by milestone">
      {groups.length === 0 && <li className="grp cs-quiet">{plan ? "The plan lists no files yet." : "Plan the project to see its files by milestone."}</li>}
      {groups.map((group) => (
        <MilestoneGroup key={group.label} group={group} absolute={absolute} activePath={activePath} onOpenFile={onOpenFile} statusOf={statusOf} />
      ))}
    </ul>
  );
}

/** Props for one group of the Milestones view. */
interface MilestoneGroupProps {
  group: FileGroup;
  absolute: (path: string) => string;
  activePath: string | null;
  onOpenFile: FilesPanelProps["onOpenFile"];
  statusOf: FilesPanelProps["statusOf"];
}

/** One heading ("Now · Check in each day") and its files. */
function MilestoneGroup({ group, absolute, activePath, onOpenFile, statusOf }: MilestoneGroupProps) {
  return (
    <>
      <li className="grp">{group.label}</li>
      {group.files.map((file) => {
        const path = absolute(file.path);
        const name = file.path.slice(file.path.lastIndexOf("/") + 1);
        const marker = statusOf({ name, path, isDir: false });
        const gitClass = marker === "U" ? "g-u" : marker === "A" ? "g-a" : marker ? "g-m" : "";
        const classes = [gitClass, group.kind === "later" ? "later" : "", path === activePath ? "sel" : ""].filter(Boolean).join(" ");
        return (
          <li key={file.path} className={classes} tabIndex={0} title={file.path} onClick={() => onOpenFile(path, true)}
            onKeyDown={(event) => event.key === "Enter" && onOpenFile(path, true)}>
            <span className="fi">{fileBadge(name).label}</span>
            {file.path}
            {marker ? <em>{marker}</em> : file.tag && <small>{file.tag}</small>}
          </li>
        );
      })}
    </>
  );
}
