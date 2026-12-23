/** Tests for plan.ts. */
import { describe, expect, it } from "vitest";
import { Milestone, Plan, applyPlanChange, currentMilestoneIndex, emptyPlan, milestoneProgress, nextTask, parsePlan, planToMarkdown } from "./plan";

/** A milestone with tasks in the given states. */
function milestone(name: string, statuses: ("todo" | "doing" | "done")[]): Milestone {
  return {
    id: name,
    name,
    learn: "x",
    files: [],
    tasks: statuses.map((status, i) => ({ id: `T-${i}`, title: `${name} ${i}`, what: "", doneWhen: [], steps: [], files: [], learn: [], status })),
  };
}

function plan(...milestones: Milestone[]): Plan {
  return { ...emptyPlan("idea", new Date(0)), title: "T", milestones };
}

describe("progress", () => {
  it("counts finished tasks", () => {
    expect(milestoneProgress(milestone("a", ["done", "todo"]))).toBe(0.5);
  });

  it("finds the current milestone and the next task", () => {
    const p = plan(milestone("a", ["done"]), milestone("b", ["done", "doing", "todo"]));
    expect(currentMilestoneIndex(p)).toBe(1);
    expect(nextTask(p)?.title).toBe("b 1");
  });

  it("has no next task when the plan is empty", () => {
    expect(nextTask(plan())).toBeNull();
  });
});

describe("saving", () => {
  it("round-trips through JSON and fills missing fields", () => {
    const p = plan(milestone("a", ["todo"]));
    expect(parsePlan(JSON.stringify(p))).toEqual(p);
    expect(parsePlan(JSON.stringify({ milestones: [] }))?.mode).toBe("build");
  });

  it("reads the mode of plans saved before version 2 from learningMode", () => {
    const learning = parsePlan(JSON.stringify({ milestones: [], learningMode: true }));
    expect(learning?.mode).toBe("learn");
    expect(learning).not.toHaveProperty("learningMode");
    expect(parsePlan(JSON.stringify({ milestones: [], learningMode: false }))?.mode).toBe("build");
    expect(parsePlan(JSON.stringify({ milestones: [], mode: "learn", learningMode: false }))?.mode).toBe("learn");
  });

  it("rejects text that is not a plan", () => {
    expect(parsePlan("{oops")).toBeNull();
    expect(parsePlan("{}")).toBeNull();
  });

  it("writes readable Markdown with checkboxes", () => {
    const md = planToMarkdown(plan(milestone("Add habits", ["done", "todo"])));
    expect(md).toContain("## 1. Add habits");
    expect(md).toContain("- [x] T-0 Add habits 0");
    expect(md).toContain("- [ ] T-1 Add habits 1");
  });
});

describe("applyPlanChange", () => {
  it("takes a whole plan as it is", () => {
    const next = plan(milestone("a", ["todo"]));
    expect(applyPlanChange(null, next)).toBe(next);
  });

  it("applies a function to the latest plan, so an earlier edit is kept", () => {
    // The person ticks a task while a slower change (adding a task) is still on its way.
    const start = plan(milestone("a", ["todo", "todo"]));
    const ticked = { ...start, milestones: [{ ...start.milestones[0], tasks: start.milestones[0].tasks.map((t, i) => (i === 1 ? { ...t, status: "done" as const } : t)) }] };
    const addTask = (latest: Plan): Plan => ({ ...latest, notes: "task added" });
    const result = applyPlanChange(ticked, addTask);
    expect(result?.milestones[0].tasks[1].status).toBe("done");
    expect(result?.notes).toBe("task added");
  });

  it("ignores a function when there is no plan", () => {
    expect(applyPlanChange(null, (latest) => latest)).toBeNull();
  });
});
