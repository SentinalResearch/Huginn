/**
 * Plan screen: the timing of the plan drawing itself on the right, as a list of steps.
 *
 * Timings come from the mockup's `playPlan()` (docs/design/mentor-editor.html), measured from
 * the moment the plan arrives:
 *   - the title types itself, one character every 28 ms;
 *   - 200 ms later the meta line appears;
 *   - milestones appear 700 ms apart from 400 ms after that, each ring filling 350 ms later;
 *   - the "Layout" label at +600 ms, then one tree line every 260 ms from +700 ms;
 *   - the "Plan drawn" note 200 ms before "ready"; "ready" (and "Start coding →") 600 ms after
 *     the last milestone; the suggestion chips 1.4 s after "ready".
 *
 * On a revision only what changed is drawn again: an unchanged title is not retyped, and
 * unchanged milestones and tree lines stay on screen while the new ones appear.
 *
 * Pure functions only; tested in drawSchedule.test.ts. useDrawing.ts runs the steps with timers.
 */
import type { Milestone, Plan } from "../../modules/project_space";

/** What of the plan is on screen right now. */
export interface DrawState {
  /** The title typed so far. */
  title: string;
  /** True until the title starts typing: show the placeholder. */
  titleEmpty: boolean;
  meta: boolean;
  /** Keys (see `milestoneKey`) of milestones shown, and of those whose ring has filled. */
  shown: string[];
  set: string[];
  layoutLabel: boolean;
  /** Tree lines shown, as their text. */
  lines: string[];
  ready: boolean;
  suggest: boolean;
}

/** One change to the drawing, `at` milliseconds after the plan arrived. */
export type DrawStep = { at: number } & (
  | { kind: "title"; text: string }
  | { kind: "meta" }
  | { kind: "milestone"; key: string }
  | { kind: "ring"; key: string }
  | { kind: "layoutLabel" }
  | { kind: "line"; text: string }
  | { kind: "note" }
  | { kind: "ready" }
  | { kind: "suggest" }
);

/** Timings from the mockup's playPlan(), in milliseconds. */
export const TIMING = {
  titleChar: 28,
  afterTitle: 200,
  firstMilestone: 400,
  betweenMilestones: 700,
  ringDelay: 350,
  layoutLabel: 600,
  firstLine: 700,
  betweenLines: 260,
  readyAfterMilestones: 600,
  noteBeforeReady: 200,
  suggestAfterReady: 1400,
} as const;

/**
 * A milestone's key for drawing: its id plus everything shown, so a changed milestone gets a
 * new key and is drawn again, while an unchanged one keeps its place.
 */
export function milestoneKey(milestone: Milestone): string {
  return `${milestone.id}|${milestone.name}|${milestone.learn}|${(milestone.learnMarks ?? []).join(",")}|${milestone.files.join(",")}`;
}

/** Nothing drawn: the placeholder title. */
export const EMPTY_DRAW: DrawState = { title: "", titleEmpty: true, meta: false, shown: [], set: [], layoutLabel: false, lines: [], ready: false, suggest: false };

/**
 * The plan fully drawn, with no animation (for a plan that already exists).
 *
 * @param plan The plan.
 * @returns The finished drawing.
 */
export function fullDraw(plan: Plan): DrawState {
  const keys = plan.milestones.map(milestoneKey);
  return { title: plan.title, titleEmpty: !plan.title, meta: true, shown: keys, set: keys, layoutLabel: plan.layout.length > 0, lines: plan.layout, ready: true, suggest: true };
}

/** The title-typing steps: one per character. Returns the steps and when typing ends. */
function titleSteps(title: string): { steps: DrawStep[]; end: number } {
  const steps: DrawStep[] = [{ at: 0, kind: "title", text: "" }];
  for (let i = 1; i <= title.length; i++) steps.push({ at: i * TIMING.titleChar, kind: "title", text: title.slice(0, i) });
  return { steps, end: title.length * TIMING.titleChar };
}

/**
 * Plans the drawing of `next`, keeping on screen what is unchanged from `previous`.
 *
 * @param previous The plan on screen before, or null.
 * @param next The plan to draw.
 * @returns The state to start from and the steps to apply, in time order.
 */
export function planDraw(previous: Plan | null, next: Plan): { start: DrawState; steps: DrawStep[] } {
  const keepTitle = !!previous && previous.title === next.title && !!next.title;
  const oldKeys = new Set(previous?.milestones.map(milestoneKey) ?? []);
  const keys = next.milestones.map(milestoneKey);
  const kept = keys.filter((k) => oldKeys.has(k));
  const keptLines = next.layout.filter((line) => previous?.layout.includes(line));
  const start: DrawState = { ...EMPTY_DRAW, title: keepTitle ? next.title : "", titleEmpty: !keepTitle, shown: kept, set: kept, layoutLabel: keptLines.length > 0, lines: keptLines };

  const title = keepTitle ? { steps: [], end: 0 } : titleSteps(next.title);
  const t2 = title.end + TIMING.afterTitle;
  const steps: DrawStep[] = [...title.steps, { at: t2, kind: "meta" }];

  const fresh = keys.filter((k) => !oldKeys.has(k));
  fresh.forEach((key, i) => {
    const at = t2 + TIMING.firstMilestone + i * TIMING.betweenMilestones;
    steps.push({ at, kind: "milestone", key }, { at: at + TIMING.ringDelay, kind: "ring", key });
  });

  if (next.layout.length) steps.push({ at: t2 + TIMING.layoutLabel, kind: "layoutLabel" });
  next.layout
    .filter((line) => !keptLines.includes(line))
    .forEach((text, i) => steps.push({ at: t2 + TIMING.firstLine + i * TIMING.betweenLines, kind: "line", text }));

  const ready = t2 + TIMING.firstMilestone + fresh.length * TIMING.betweenMilestones + TIMING.readyAfterMilestones;
  steps.push({ at: ready - TIMING.noteBeforeReady, kind: "note" }, { at: ready, kind: "ready" }, { at: ready + TIMING.suggestAfterReady, kind: "suggest" });
  return { start, steps: steps.sort((a, b) => a.at - b.at) };
}

/** Adds `item` to a list if it is not there. */
function including(list: string[], item: string): string[] {
  return list.includes(item) ? list : [...list, item];
}

/**
 * Applies one step to the drawing. Lines and milestones are kept in plan order by the
 * components, so the order of `shown` and `lines` here does not matter.
 *
 * @param state The drawing now.
 * @param step The step to apply. "note" changes nothing here; the screen adds the chat note.
 * @returns The new drawing.
 */
export function applyStep(state: DrawState, step: DrawStep): DrawState {
  switch (step.kind) {
    case "title":
      return { ...state, title: step.text, titleEmpty: false };
    case "meta":
      return { ...state, meta: true };
    case "milestone":
      return { ...state, shown: including(state.shown, step.key) };
    case "ring":
      return { ...state, set: including(state.set, step.key) };
    case "layoutLabel":
      return { ...state, layoutLabel: true };
    case "line":
      return { ...state, lines: including(state.lines, step.text) };
    case "note":
      return state;
    case "ready":
      return { ...state, ready: true };
    case "suggest":
      return { ...state, suggest: true };
  }
}
