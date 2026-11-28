/** Tests for feed.ts: how test runs and milestones become feed events. */
import { describe, expect, it } from "vitest";
import { emptyPlan } from "../project_space";
import type { Plan, Task } from "../project_space";
import { finishedMilestones, relativeTime, testsItem } from "./feed";

const task = (title: string, status: Task["status"]): Task => ({ id: title, title, what: "", doneWhen: [], steps: [], files: [], learn: [], status });

/** A plan with one milestone whose tasks have the given statuses. */
function planWith(statuses: Task["status"][]): Plan {
  const plan = emptyPlan("habit tracker", new Date(0));
  plan.milestones = [{ id: "m1", name: "Add and list habits", learn: "", files: [], tasks: statuses.map((s, i) => task(`Task ${i + 1}`, s)) }];
  return plan;
}

describe("relativeTime", () => {
  it("speaks like the mockup", () => {
    expect(relativeTime(1000, 30_000)).toBe("just now");
    expect(relativeTime(0, 2 * 60_000 + 5)).toBe("2 min");
    expect(relativeTime(0, 3 * 60 * 60_000)).toBe("3 h");
  });
});

describe("testsItem", () => {
  it("copies the counts and the time of the run", () => {
    const item = testsItem({ tests: [], passed: 4, failed: 1, ranAt: 42 });
    expect(item).toMatchObject({ kind: "tests", passed: 4, failed: 1, at: 42 });
  });
});

describe("finishedMilestones", () => {
  it("announces a milestone when its last task is done", () => {
    const items = finishedMilestones(planWith(["done", "doing"]), planWith(["done", "done"]), 7);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ number: 1, name: "Add and list habits", tasks: ["Task 1", "Task 2"], at: 7 });
  });

  it("stays quiet when a plan is first opened or nothing finished", () => {
    expect(finishedMilestones(null, planWith(["done"]), 0)).toEqual([]);
    expect(finishedMilestones(planWith(["done"]), planWith(["done"]), 0)).toEqual([]);
    expect(finishedMilestones(planWith(["todo"]), planWith(["doing"]), 0)).toEqual([]);
  });
});
