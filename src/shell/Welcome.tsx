/**
 * App shell: the welcome screen shown when no folder is open.
 *
 * A greeting, the Open Folder button, recent projects, and whether the models are ready,
 * following the Calm editor mockup. The idea box and planning wizard from the mockup come with
 * the Kickoff milestone; until then this screen opens existing folders.
 */
import { RecentProject, describeWhen } from "./recentProjects";

export interface WelcomeProps {
  recent: RecentProject[];
  onOpenFolder: () => void;
  onOpenRecent: (path: string) => void;
  /** One line about the models, for example "Both models ready on your machines." */
  modelLine: string;
  modelsReady: boolean;
  onOpenModels: () => void;
}

/** "Good morning", "Good afternoon" or "Good evening", by the clock. */
function greeting(hour: number): string {
  if (hour < 12) return "Good morning.";
  if (hour < 18) return "Good afternoon.";
  return "Good evening.";
}

/** Last part of a path, for the project's name. */
function folderName(path: string): string {
  return path.slice(path.replace(/\/$/, "").lastIndexOf("/") + 1).replace(/\/$/, "");
}

export function Welcome(props: WelcomeProps) {
  const now = Date.now();
  return (
    <div className="center">
      <h1 className="st">{greeting(new Date().getHours())}</h1>
      <div className="idea st" style={{ "--i": 1 } as React.CSSProperties}>
        <p className="idea-text">Open a project folder to start writing code with a patient mentor nearby.</p>
        <div className="row end">
          <button className="btn pri" onClick={props.onOpenFolder}>Open Folder</button>
        </div>
      </div>
      {props.recent.length > 0 && (
        <div className="st" style={{ "--i": 2 } as React.CSSProperties}>
          <p className="lab">Recent</p>
          <ul className="recent">
            {props.recent.map((project) => (
              <li key={project.path}>
                <div>
                  <button className="link" onClick={() => props.onOpenRecent(project.path)}>{folderName(project.path)}</button>
                  <br />
                  <small>{project.path}</small>
                </div>
                <small>{describeWhen(project.openedAt, now)}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="muted small st" style={{ "--i": 3 } as React.CSSProperties}>
        <span className={props.modelsReady ? "dot" : "dot idle"} />
        {props.modelLine}{" "}
        <button className="link" onClick={props.onOpenModels}>Models</button>
      </p>
    </div>
  );
}
