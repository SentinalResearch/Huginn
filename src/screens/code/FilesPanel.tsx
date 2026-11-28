/**
 * Code screen: the Files panel docked on the left (mockup `aside.sheet.ftree#ftree`):
 *
 *   habit-tracker              +  ⎇ main     "+" opens the New file box (NewFileBox)
 *   [ Folders | Milestones ]
 *   ▾ tests …                     the tree (files module's FileTree), or files grouped by plan
 *   ● 3 changes +34 −2   Commit…  the git module's ChangesLine, which opens the Commit page
 *
 * "Milestones" groups the plan's files: Now · current milestone, Done · each finished one,
 * Later (tagged M3, M4). The screen passes git markers and the plan in; this file only lays out.
 */
import { useEffect, useState } from "react";
import { DirEntry, FileTree, fileBadge } from "../../modules/files";
import { ChangesLine } from "../../modules/git";
import type { Plan } from "../../modules/project_space";
import { FileGroup, milestoneGroups } from "./milestoneGroups";
import { NewFileBox } from "./NewFileBox";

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
  /** Creates a file at a path relative to the project; resolves to an error, or null when done. */
  onCreateFile: (relativePath: string) => Promise<string | null>;
  /** A new value opens the New file box (the quick-open command "New file…"). */
  newFileSignal: number;
}

/** The Files panel. */
export function FilesPanel(props: FilesPanelProps) {
  const [view, setView] = useState<"folders" | "milestones">("folders");
  const [creating, setCreating] = useState(false);
  // The first value is not a request; later values are.
  const [firstSignal] = useState(props.newFileSignal);
  useEffect(() => {
    if (props.newFileSignal !== firstSignal) setCreating(true);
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
        <button className="tib addf" title="New file" aria-label="New file" onClick={() => setCreating(true)}>
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M8 3.5v9M3.5 8h9" />
          </svg>
        </button>
        {props.branch && <BranchLabel branch={props.branch} ahead={props.ahead ?? 0} />}
      </div>
      {creating && <NewFileBox onCreate={props.onCreateFile} onDone={() => setCreating(false)} />}
      <FileTree
        rootPath={props.root}
        activePath={props.activePath}
        onOpenFile={(path) => props.onOpenFile(path)}
        statusOf={props.statusOf}
        laterOf={props.laterOf}
        refreshSignal={props.treeSignal}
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
