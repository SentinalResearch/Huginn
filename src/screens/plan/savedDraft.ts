/**
 * Plan screen: the unsaved draft plan, as kept in the session store between launches.
 *
 * The planning conversation was saved but the drawn draft was not, so after a relaunch the chat
 * said "Plan drawn" over an empty canvas, and the next message planned from scratch. PlanScreen
 * now saves `{ base, draft }` under the sessions key `planDraft` whenever the draft differs from
 * the saved plan (`base` is the saved plan it started from, or null before the first save), and
 * null once it is saved. On the next launch, `draftToRestore` decides what, if anything, to show.
 *
 * Pure functions only; tested in savedDraft.test.ts.
 */
import { Plan, hasUnsavedChanges, rebaseDraft } from "../../modules/project_space";

/** What is kept in the session store for an unsaved draft. */
export interface SavedDraft {
  /** The saved plan the draft started from, or null when nothing was saved yet. */
  base: Plan | null;
  /** The draft as it was drawn. */
  draft: Plan;
}

/** True for something shaped like a plan (a broken or older save is ignored). */
function looksLikePlan(value: unknown): value is Plan {
  return !!value && typeof value === "object" && Array.isArray((value as Plan).milestones);
}

/** Reads a stored value as a SavedDraft, or null when it isn't one. */
function asSavedDraft(value: unknown): SavedDraft | null {
  if (!value || typeof value !== "object") return null;
  const { base, draft } = value as Partial<SavedDraft>;
  if (!looksLikePlan(draft)) return null;
  return { base: looksLikePlan(base) ? base : null, draft };
}

/**
 * Decides which draft to show when the Plan screen opens a project.
 *
 * @param stored What the session store holds under `planDraft` (anything; checked here).
 * @param plan The project's saved plan now, or null.
 * @returns The draft to draw, or null to show the saved plan (or nothing) as before:
 *   - no saved plan: the stored draft, as it was;
 *   - a saved plan, and the draft was made from an earlier version of it: the draft with
 *     everything saved since merged in (`rebaseDraft`), if it still differs from the plan;
 *   - a saved plan, but the draft was made before any plan was saved: null, it is out of date.
 */
export function draftToRestore(stored: unknown, plan: Plan | null): Plan | null {
  const saved = asSavedDraft(stored);
  if (!saved) return null;
  if (!plan) return saved.draft;
  if (!saved.base) return null;
  const merged = rebaseDraft(saved.draft, saved.base, plan);
  return hasUnsavedChanges(merged, plan) ? merged : null;
}

/** What to store for the current draft: a SavedDraft while there are unsaved changes, else null. */
export function draftToStore(draft: Plan | null, base: Plan | null): SavedDraft | null {
  return draft && hasUnsavedChanges(draft, base) ? { base, draft } : null;
}
