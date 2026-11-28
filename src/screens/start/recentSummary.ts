/**
 * Start screen: what one row of the Existing project list says, from that project's plan.
 *
 * Used by RecentPanel.tsx. Pure (tested in recentSummary.test.ts): the panel loads each plan
 * with `loadPlan` and passes it in. Wording follows the mockup's `.recent` rows:
 * "Milestone 2 of 4 · yesterday", "Planning · Nov 3", or only the date when there is no plan.
 */
import { Plan, currentMilestoneIndex, milestoneProgress } from "../../modules/project_space";
import { RecentProject, describeWhen } from "../../shell/recentProjects";

/** One row of the list. */
export interface RecentSummary {
  /** Folder name, e.g. "habit-tracker". */
  name: string;
  /** The small grey line under the name. */
  line: string;
  /** Overall progress for the bar, 0 to 100 (%). */
  percent: number;
}

/**
 * Summarises a recent project. `plan` is null when the folder has no plan (or it is not
 * loaded yet). `now` is milliseconds since 1970, passed in so tests are stable.
 */
export function summarizeRecent(project: RecentProject, plan: Plan | null, now: number): RecentSummary {
  const name = folderName(project.path);
  const when = describeWhen(project.openedAt, now);
  if (!plan) return { name, line: when, percent: 0 };
  const percent = overallPercent(plan);
  const after = lowerRelative(when);
  if (!hasStarted(plan)) return { name, line: `Planning · ${after}`, percent };
  if (percent >= 100) return { name, line: `All milestones done · ${after}`, percent: 100 };
  const current = currentMilestoneIndex(plan) + 1;
  return { name, line: `Milestone ${current} of ${plan.milestones.length} · ${after}`, percent };
}

/** The average of the milestones' progress, as a whole percent. No milestones: 0. */
export function overallPercent(plan: Plan): number {
  if (plan.milestones.length === 0) return 0;
  const total = plan.milestones.reduce((sum, milestone) => sum + milestoneProgress(milestone), 0);
  return Math.round((total / plan.milestones.length) * 100);
}

// Still planning: no milestones yet, or not one task or milestone finished.
function hasStarted(plan: Plan): boolean {
  return plan.milestones.some((milestone) => milestoneProgress(milestone) > 0);
}

// "Yesterday" reads as "yesterday" after a dot, like the mockup; dates such as "Nov 3" stay.
function lowerRelative(when: string): string {
  return when === "Today" || when === "Yesterday" ? when.toLowerCase() : when;
}

// The last part of a folder path, ignoring a trailing slash.
function folderName(path: string): string {
  const parts = path.replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] || path;
}
