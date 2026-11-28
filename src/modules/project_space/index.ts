/**
 * `project_space` module: public entry point. See README.md in this folder.
 */
export { PLAN_VERSION, currentMilestoneIndex, emptyPlan, milestoneProgress, nextTask, parsePlan, planToMarkdown } from "./plan";
export type { Milestone, Plan, Task } from "./plan";
export { PLAN_JSON, PLAN_MD, loadPlan, savePlan } from "./api";
