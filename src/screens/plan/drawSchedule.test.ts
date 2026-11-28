/** Tests for drawSchedule.ts: when each part of the plan appears. */
import { describe, expect, it } from "vitest";
import { Plan, emptyPlan } from "../../modules/project_space";
import { EMPTY_DRAW, TIMING, applyStep, fullDraw, milestoneKey, planDraw } from "./drawSchedule";

/** A plan with milestones named `names` and a two-line layout. */
function plan(title: string, ...names: string[]): Plan {
  const milestones = names.map((name, i) => ({ id: `M-${i + 1}`, name, learn: "x", files: [], tasks: [] }));
  return { ...emptyPlan("idea", new Date(0)), title, milestones, layout: ["app/", "└ main.py"] };
}

describe("planDraw", () => {
  it("types the title, then shows milestones 700 ms apart, then ready", () => {
    const { start, steps } = planDraw(null, plan("Hi", "a", "b"));
    expect(start).toEqual(EMPTY_DRAW);
    const t2 = 2 * TIMING.titleChar + TIMING.afterTitle;
    const milestones = steps.filter((s) => s.kind === "milestone").map((s) => s.at);
    expect(milestones).toEqual([t2 + 400, t2 + 1100]);
    expect(steps.find((s) => s.kind === "ready")?.at).toBe(t2 + 400 + 2 * 700 + 600);
    const end = steps.reduce(applyStep, start);
    expect(end).toMatchObject({ title: "Hi", ready: true, suggest: true, lines: ["app/", "└ main.py"] });
    expect(end.set).toHaveLength(2);
  });

  it("redraws only what changed in a revision", () => {
    const before = plan("Hi", "a", "b");
    const after = plan("Hi", "a", "c");
    const { start, steps } = planDraw(before, after);
    expect(start.title).toBe("Hi");
    expect(start.shown).toEqual([milestoneKey(after.milestones[0])]);
    expect(start.lines).toEqual(after.layout);
    expect(steps.filter((s) => s.kind === "title")).toHaveLength(0);
    expect(steps.filter((s) => s.kind === "milestone")).toHaveLength(1);
  });
});

describe("fullDraw", () => {
  it("shows everything at once", () => {
    expect(fullDraw(plan("Hi", "a"))).toMatchObject({ title: "Hi", ready: true, layoutLabel: true });
  });
});
