/**
 * Start screen: the Existing project panel (mockup `#moreOpen`).
 *
 * Lists the recently opened projects as the mockup's `.recent a` rows (name, a small line from
 * the project's plan, a progress bar, "Continue"), and an "Open folder…" button. Used by
 * StartScreen.tsx inside the corner's `.more` panel. Reads each project's plan through the
 * project_space module every time the panel opens, so the lines are current.
 */
import { useEffect, useState } from "react";
import { pickFolder } from "../../modules/files";
import { Plan, loadPlan } from "../../modules/project_space";
import type { RecentProject } from "../../shell/recentProjects";
import { summarizeRecent } from "./recentSummary";

/** Props of RecentPanel. */
export interface RecentPanelProps {
  /** True while the panel is open: loads plans and grows the bars. */
  open: boolean;
  recent: RecentProject[];
  /** Opens a project folder by absolute path. */
  onOpenProject: (root: string) => void;
}

/**
 * The Existing project panel. Side effects: reads `project.plan.json` of each recent project
 * when opened; "Open folder…" shows the macOS folder dialog.
 */
export function RecentPanel({ open, recent, onOpenProject }: RecentPanelProps) {
  const plans = usePlans(open, recent);
  const filled = useGrowOnOpen(open);
  const now = Date.now();

  async function openFolder() {
    const root = await pickFolder().catch(() => null);
    if (root) onOpenProject(root);
  }

  return (
    <>
      <div className="recent">
        {recent.length === 0 && <p className="start-empty">No projects yet. Open a folder to begin.</p>}
        {recent.map((project) => {
          const summary = summarizeRecent(project, plans[project.path] ?? null, now);
          return (
            <a
              key={project.path}
              href="#"
              title={project.path}
              onClick={(event) => {
                event.preventDefault();
                onOpenProject(project.path);
              }}
            >
              <span>
                {summary.name}
                <small>{summary.line}</small>
              </span>
              <span className="prog">
                <b style={{ width: filled ? `${summary.percent}%` : 0 }} />
              </span>
              <em>Continue</em>
            </a>
          );
        })}
      </div>
      <button className="btn ghost" style={{ marginTop: 8 }} onClick={openFolder}>
        Open folder…
      </button>
    </>
  );
}

// Loads each recent project's plan when the panel opens. Missing plans are stored as null, and so
// are unreadable ones: the list only shows a summary, and opening the project deals with them.
function usePlans(open: boolean, recent: RecentProject[]): Record<string, Plan | null> {
  const [plans, setPlans] = useState<Record<string, Plan | null>>({});
  useEffect(() => {
    if (!open) return;
    let current = true;
    Promise.all(recent.map(async (project) => [project.path, await loadPlan(project.path).catch(() => null)] as const)).then((pairs) => {
      if (current) setPlans(Object.fromEntries(pairs));
    });
    return () => {
      current = false;
    };
  }, [open, recent]);
  return plans;
}

// Like the mockup's fill(): bars start at 0 and grow once the panel is open. Two frames
// apart, so the browser paints the 0 width first and the CSS transition has a start.
function useGrowOnOpen(open: boolean): boolean {
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    setFilled(false);
    if (!open) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setFilled(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [open]);
  return filled;
}
