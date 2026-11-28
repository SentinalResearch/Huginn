/**
 * `project_space` module: loads and saves the plan in the project folder.
 *
 * Uses the `read_file` and `write_file` Tauri commands (src-tauri/src/files.rs). The plan is two
 * files: `project.plan.json` (what the app reads) and `PLAN.md` (what people read).
 */
import { invoke } from "@tauri-apps/api/core";
import { Plan, parsePlan, planToMarkdown } from "./plan";

/** File names inside the project folder. */
export const PLAN_JSON = "project.plan.json";
export const PLAN_MD = "PLAN.md";

/** Joins a project folder and a file name. macOS paths use "/". */
function inProject(root: string, name: string): string {
  return root.endsWith("/") ? root + name : `${root}/${name}`;
}

/** Loads the plan of the project at `root`, or null if it has none (or it can't be read). */
export async function loadPlan(root: string): Promise<Plan | null> {
  try {
    return parsePlan(await invoke<string>("read_file", { path: inProject(root, PLAN_JSON) }));
  } catch {
    return null; // No plan yet is normal for an existing folder opened for the first time.
  }
}

/** Saves the plan as JSON and Markdown. Side effect: writes two files in the project folder. */
export async function savePlan(root: string, plan: Plan): Promise<void> {
  await invoke("write_file", { path: inProject(root, PLAN_JSON), contents: JSON.stringify(plan, null, 2) + "\n" });
  await invoke("write_file", { path: inProject(root, PLAN_MD), contents: planToMarkdown(plan) });
}
