/**
 * `project_space` module: public entry point. See README.md in this folder.
 */
export { PLAN_VERSION, applyPlanChange, currentMilestoneIndex, emptyPlan, milestoneProgress, nextTask, parsePlan, planToMarkdown } from "./plan";
export type { Milestone, Plan, PlanChange, Task } from "./plan";
export { PLAN_JSON, PLAN_MD, PlanUnreadableError, loadPlan, savePlan, setBrokenPlanAside } from "./api";
export { extractJsonObject } from "./modelJson";
export { parsePlanReply, planForRevision, planSummary } from "./planDraft";
export type { DraftMilestone, DraftTask, PlanDraft } from "./planDraft";
export { mergeDraft } from "./planMerge";
export { hasUnsavedChanges, rebaseDraft } from "./planRebase";
export type { MergeContext } from "./planMerge";
export { layoutLines } from "./layoutTree";
export { fileBrief, fileHeader, languageOf, plannedFiles, stripCodeFence } from "./starterFiles";
export type { FileBrief } from "./starterFiles";
