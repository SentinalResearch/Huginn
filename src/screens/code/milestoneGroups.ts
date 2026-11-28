/**
 * Code screen: groups the plan's files by milestone, for the Files panel's "Milestones" view
 * (mockup `#tvM`) and the small "later" / "milestone 3" labels in the tree and quick open.
 *
 *   Now · Check in each day      the current milestone's files
 *   Done · Add and list habits   finished milestones, one group each
 *   Later                        files only later milestones need, tagged "M3", "M4"
 *
 * Pure functions, tested in milestoneGroups.test.ts. Paths are relative to the project, as the
 * plan stores them. A file listed by several milestones is shown once, in the first group that
 * applies (now, then done, then later), so the list never repeats itself.
 */
import { Plan, currentMilestoneIndex } from "../../modules/project_space";

/** One planned file in a group. */
export interface GroupFile {
  /** Relative to the project, e.g. "tests/test_habits.py". */
  path: string;
  /** "M3" for a file in the Later group; "" otherwise. */
  tag: string;
}

/** One group of the Milestones view. */
export interface FileGroup {
  kind: "now" | "done" | "later";
  /** Heading, e.g. "Now · Check in each day". */
  label: string;
  files: GroupFile[];
}

/** Plan entries that are folders ("tests/") are layout, not files to open. */
function isFolder(path: string): boolean {
  return path.endsWith("/");
}

/** Milestone file lists can be written "./habits.py"; compare them without the "./". */
function clean(path: string): string {
  return path.replace(/^\.\//, "");
}

/** The groups for the Milestones view, in the mockup's order: now, done, later. Empty groups are left out. */
export function milestoneGroups(plan: Plan): FileGroup[] {
  const current = currentMilestoneIndex(plan);
  const seen = new Set<string>();
  // The files of one milestone not shown yet; marks them as shown.
  const take = (paths: string[], tag: string): GroupFile[] => {
    const files: GroupFile[] = [];
    for (const path of paths.map(clean)) {
      if (isFolder(path) || seen.has(path)) continue;
      seen.add(path);
      files.push({ path, tag });
    }
    return files;
  };

  const groups: FileGroup[] = [];
  const now = plan.milestones[current];
  if (now) groups.push({ kind: "now", label: `Now · ${now.name}`, files: take(now.files, "") });
  plan.milestones.slice(0, current).forEach((done) => groups.push({ kind: "done", label: `Done · ${done.name}`, files: take(done.files, "") }));
  const later = plan.milestones.slice(current + 1).flatMap((m, i) => take(m.files, `M${current + i + 2}`));
  groups.push({ kind: "later", label: "Later", files: later });
  return groups.filter((group) => group.files.length > 0);
}

/**
 * For each file that only a later milestone needs: its milestone number (1-based).
 * Files the current or a finished milestone lists are not included.
 */
export function laterMilestoneOf(plan: Plan): Map<string, number> {
  const result = new Map<string, number>();
  for (const group of milestoneGroups(plan)) {
    if (group.kind !== "later") continue;
    for (const file of group.files) result.set(file.path, Number(file.tag.slice(1)));
  }
  return result;
}
