/**
 * `project_space` module: loads and saves the plan in the project folder.
 *
 * Uses the `read_file`, `write_file`, `list_dir` and `rename_path` Tauri commands
 * (src-tauri/src/files.rs and files/manage.rs). The plan is two files: `project.plan.json`
 * (what the app reads) and `PLAN.md` (what people read).
 *
 * "No plan yet" and "a plan we can't read" are kept apart on purpose. Both used to load as null,
 * so a damaged plan file opened as a brand-new project and the next save replaced the person's
 * plan, finished tasks and notes included. Now a damaged file throws `PlanUnreadableError`, and
 * `setBrokenPlanAside` keeps it under another name before planning starts again.
 */
import { invoke } from "@tauri-apps/api/core";
import { Plan, parsePlan, planToMarkdown } from "./plan";

/** File names inside the project folder. */
export const PLAN_JSON = "project.plan.json";
export const PLAN_MD = "PLAN.md";

/** The plan file is there but is not a plan we can read (cut short, hand-edited, unreadable). */
export class PlanUnreadableError extends Error {
  constructor(readonly root: string) {
    super(`${PLAN_JSON} in ${root} could not be read as a plan.`);
    this.name = "PlanUnreadableError";
  }
}

/** Joins a project folder and a file name. macOS paths use "/". */
function inProject(root: string, name: string): string {
  return root.endsWith("/") ? root + name : `${root}/${name}`;
}

/** True when the project folder holds a plan file (even one that can't be read). */
async function planFileExists(root: string): Promise<boolean> {
  const entries = await invoke<{ name: string }[]>("list_dir", { path: root }).catch(() => []);
  return entries.some((entry) => entry.name === PLAN_JSON);
}

/**
 * Loads the plan of the project at `root`.
 *
 * @returns The plan, or null when the folder has no plan file (normal for a folder opened for
 *   the first time).
 * @throws PlanUnreadableError when the plan file exists but can't be read or isn't a plan.
 *   Callers must not save a new plan over it without `setBrokenPlanAside` first.
 */
export async function loadPlan(root: string): Promise<Plan | null> {
  const text = await invoke<string>("read_file", { path: inProject(root, PLAN_JSON) }).catch(() => null);
  if (text === null) {
    if (await planFileExists(root)) throw new PlanUnreadableError(root);
    return null;
  }
  const plan = parsePlan(text);
  if (!plan) throw new PlanUnreadableError(root);
  return plan;
}

/**
 * Moves an unreadable plan file out of the way, so a new plan can be saved without losing it.
 *
 * @param root The project folder.
 * @param now Used in the new name, e.g. `project.plan.broken-2026-11-28-1430.json`.
 * @returns The new file name (inside `root`).
 * Side effect: renames a file in the project folder. Errors: the rename fails.
 */
export async function setBrokenPlanAside(root: string, now: Date): Promise<string> {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const name = `project.plan.broken-${stamp}.json`;
  await invoke("rename_path", { from: inProject(root, PLAN_JSON), to: inProject(root, name) });
  return name;
}

/**
 * The latest save started for each project. Each new save waits for the one before it: two
 * saves running side by side could finish out of order and leave PLAN.md showing the older plan
 * while project.plan.json had the newer one (seen when the person ticked tasks quickly).
 */
const savesInProgress = new Map<string, Promise<void>>();

/**
 * Saves the plan as JSON and Markdown, after any save of the same project still in progress.
 * Side effect: writes two files in the project folder. Rejects when a write fails; a failed save
 * does not stop the next one.
 */
export function savePlan(root: string, plan: Plan): Promise<void> {
  const before = savesInProgress.get(root) ?? Promise.resolve();
  const save = before.catch(() => undefined).then(() => writePlanFiles(root, plan));
  savesInProgress.set(root, save);
  // Forget the save once it is the last one and has finished, so the map doesn't grow.
  const forget = () => savesInProgress.get(root) === save && savesInProgress.delete(root);
  save.then(forget, forget);
  return save;
}

/** Writes the two plan files, JSON first (the app reads it), then the Markdown. */
async function writePlanFiles(root: string, plan: Plan): Promise<void> {
  await invoke("write_file", { path: inProject(root, PLAN_JSON), contents: JSON.stringify(plan, null, 2) + "\n" });
  await invoke("write_file", { path: inProject(root, PLAN_MD), contents: planToMarkdown(plan) });
}
