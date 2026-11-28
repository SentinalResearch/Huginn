/**
 * Tests for milestoneGroups.ts: the Files panel's Milestones view.
 */
import { describe, expect, it } from "vitest";
import { Milestone, Plan, emptyPlan } from "../../modules/project_space";
import { laterMilestoneOf, milestoneGroups } from "./milestoneGroups";

/** A milestone with the given files; `done` marks it finished. */
function milestone(name: string, files: string[], done = false): Milestone {
  return { id: name, name, learn: "", files, tasks: [], doneAt: done ? "2026-11-01" : undefined };
}

/** The mockup's habit-tracker plan: milestone 1 done, 2 now, 3 and 4 later. */
function samplePlan(): Plan {
  const plan = emptyPlan("habits", new Date(0));
  plan.milestones = [
    milestone("Add and list habits", ["main.py", "habits.py"], true),
    milestone("Check in each day", ["habits.py", "storage.py", "tests/test_habits.py"]),
    milestone("Show streaks", ["streaks.py"]),
    milestone("Tests and README", ["tests/", "README.md", "./streaks.py"]),
  ];
  return plan;
}

describe("milestoneGroups", () => {
  it("orders now, done, later and shows each file once", () => {
    expect(milestoneGroups(samplePlan())).toEqual([
      {
        kind: "now",
        label: "Now · Check in each day",
        files: [
          { path: "habits.py", tag: "" },
          { path: "storage.py", tag: "" },
          { path: "tests/test_habits.py", tag: "" },
        ],
      },
      { kind: "done", label: "Done · Add and list habits", files: [{ path: "main.py", tag: "" }] },
      {
        kind: "later",
        label: "Later",
        files: [
          { path: "streaks.py", tag: "M3" },
          { path: "README.md", tag: "M4" },
        ],
      },
    ]);
  });

  it("is empty for a plan without milestones", () => {
    expect(milestoneGroups(emptyPlan("x", new Date(0)))).toEqual([]);
  });
});

describe("laterMilestoneOf", () => {
  it("numbers only the files that later milestones need", () => {
    const later = laterMilestoneOf(samplePlan());
    expect(later.get("streaks.py")).toBe(3);
    expect(later.get("README.md")).toBe(4);
    expect(later.has("habits.py")).toBe(false);
  });
});
