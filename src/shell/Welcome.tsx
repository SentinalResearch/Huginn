/**
 * App shell: the welcome screen shown when no folder is open, from the Mentor editor mockup.
 *
 * A large Swiss-style headline, the Open Folder button, recent projects, and which models are
 * ready with the keyboard shortcuts. The idea box and planning wizard from the mockup come with
 * the Kickoff milestone; until then this screen opens existing folders.
 */
import { RecentProject, describeWhen } from "./recentProjects";

/** One model line in the "Ready" column. */
export interface ReadyModel {
  label: string;
  where: string;
  ready: boolean;
}

export interface WelcomeProps {
  recent: RecentProject[];
  onOpenFolder: () => void;
  onOpenRecent: (path: string) => void;
  models: ReadyModel[];
  onOpenModels: () => void;
}

/** "good morning", "good afternoon" or "good evening", by the clock. */
function greeting(hour: number): string {
  if (hour < 12) return "good morning";
  if (hour < 18) return "good afternoon";
  return "good evening";
}

/** Last part of a path, for the project's name. */
function folderName(path: string): string {
  const trimmed = path.replace(/\/$/, "");
  return trimmed.slice(trimmed.lastIndexOf("/") + 1);
}

export function Welcome(props: WelcomeProps) {
  const now = Date.now();
  return (
    <div className="center">
      <div className="hello st">
        <span className="ovl">{greeting(new Date().getHours())}</span>
        <h1>
          What are we <span className="hl">building</span> <span className="tail">next?</span>
        </h1>
        <p>Open a project folder. You write the code; the mentor helps you understand it.</p>
      </div>

      <div className="row st" style={{ "--i": 1 } as React.CSSProperties}>
        <button className="btn pri lg" onClick={props.onOpenFolder}>Open Folder…</button>
      </div>

      <div className="grid2 st" style={{ "--i": 2 } as React.CSSProperties}>
        <div>
          <p className="lab">RECENT PROJECTS</p>
          <div className="recent">
            {props.recent.length === 0 && <p className="muted small">Projects you open will appear here.</p>}
            {props.recent.map((project) => (
              <button key={project.path} onClick={() => props.onOpenRecent(project.path)} title={project.path}>
                <span>{folderName(project.path)}</span>
                <small>{describeWhen(project.openedAt, now)}</small>
                <small className="path">{project.path}</small>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="lab">READY</p>
          <div className="tip">
            {props.models.map((m) => (
              <div key={m.label}>
                <span className={m.ready ? "dot" : "dot idle"} />
                <b>{m.label}</b> {m.where}
              </div>
            ))}
            <button className="link" onClick={props.onOpenModels}>Models and appearance…</button>
            <div className="keys">
              <kbd>⌘K</kbd>
              <span>ask the mentor</span>
              <kbd>⌘.</kbd>
              <span>focus mode</span>
              <kbd>⌘S</kbd>
              <span>save</span>
              <kbd>Tab</kbd>
              <span>accept a suggestion</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
