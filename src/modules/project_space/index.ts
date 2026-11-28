/**
 * `project_space` module: public entry point. See README.md in this folder.
 */
export { PLAN_VERSION, currentMilestoneIndex, emptyPlan, milestoneProgress, nextTask, parsePlan, planToMarkdown } from "./plan";
export type { Milestone, Plan, Task } from "./plan";
export { PLAN_JSON, PLAN_MD, loadPlan, savePlan } from "./api";
export { extractJsonObject, parsePlanReply, planSummary, planToDraftJson } from "./planDraft";
export type { DraftMilestone, DraftTask, PlanDraft } from "./planDraft";
export { mergeDraft } from "./planMerge";
export type { MergeContext } from "./planMerge";
export { layoutLines } from "./layoutTree";
export { fileBrief, fileHeader, languageOf, plannedFiles, stripCodeFence } from "./starterFiles";
export type { FileBrief } from "./starterFiles";
