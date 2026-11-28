/**
 * Tests for the Existing project rows (recentSummary.ts). Each case is a kind of project the
 * list can show.
 */
import { describe, expect, it } from "vitest";
import { Milestone, Plan, emptyPlan } from "../../modules/project_space";
import { overallPercent, summarizeRecent } from "./recentSummary";

const NOW = new Date(2026, 10, 28, 12).getTime();
const YESTERDAY = NOW - 24 * 60 * 60 * 1000;
const NOV_3 = new Date(2026, 10, 3, 12).getTime();

/** A milestone with `done` of `total` tasks finished. */
function milestone(id: string, done: number, total: number): Milestone {
  const tasks = Array.from({ length: total }, (_, i) => ({
    id: `T-${id}${i}`, title: "", what: "", doneWhen: [], steps: [], files: [], learn: [],
    status: i < done ? ("done" as const) : ("todo" as const),
  }));
  return { id, name: id, learn: "", files: [], tasks };
}

function planWith(milestones: Milestone[]): Plan {
  return { ...emptyPlan("idea", new Date(NOW)), milestones };
}

describe("summarizeRecent", () => {
  it("shows only the date for a folder without a plan", () => {
    expect(summarizeRecent({ path: "/Users/me/Projects/notes/", openedAt: NOV_3 }, null, NOW)).toEqual({ name: "notes", line: "Nov 3", percent: 0 });
  });

  it("says Planning while nothing is finished", () => {
    const plan = planWith([milestone("a", 0, 2)]);
    expect(summarizeRecent({ path: "/p/recipe-scraper", openedAt: NOV_3 }, plan, NOW).line).toBe("Planning · Nov 3");
  });

  it("names the current milestone, with a lower-case relative day", () => {
    const plan = planWith([milestone("a", 2, 2), milestone("b", 1, 4), milestone("c", 0, 1), milestone("d", 0, 1)]);
    const summary = summarizeRecent({ path: "/p/habit-tracker", openedAt: YESTERDAY }, plan, NOW);
    expect(summary.line).toBe("Milestone 2 of 4 · yesterday");
    expect(summary.percent).toBe(31); // (1 + 0.25 + 0 + 0) / 4
  });

  it("says when every milestone is done", () => {
    const plan = planWith([milestone("a", 1, 1)]);
    expect(summarizeRecent({ path: "/p/x", openedAt: NOW }, plan, NOW)).toMatchObject({ line: "All milestones done · today", percent: 100 });
  });
});

describe("overallPercent", () => {
  it("is 0 for a plan with no milestones", () => {
    expect(overallPercent(planWith([]))).toBe(0);
  });
});
