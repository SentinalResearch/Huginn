/** Tests for planMerge.ts and layoutTree.ts: building a plan from a draft and revising it. */
import { describe, expect, it } from "vitest";
import { layoutLines } from "./layoutTree";
import type { PlanDraft } from "./planDraft";
import { mergeDraft } from "./planMerge";

const context = { idea: "Track my habits", rootName: "habit-tracker", now: new Date(0) };

/** A draft with milestones named `names`, each with one task called "<name> task". */
function draft(...names: string[]): PlanDraft {
  return {
    title: "Habits",
    sessions: 5,
    milestones: names.map((name) => ({ id: "", name, learn: "x", marks: [], files: [], tasks: [{ id: "", title: `${name} task`, what: "", doneWhen: [], steps: [], learn: [], files: [`${name}.py`] }] })),
    layout: names.map((name) => `${name}.py`),
    suggestions: [],
  };
}

describe("mergeDraft", () => {
  it("builds a first plan with ids and the first task in progress", () => {
    const plan = mergeDraft(null, draft("add", "check"), context);
    expect(plan.idea).toBe("Track my habits");
    expect(plan.milestones.map((m) => m.id)).toEqual(["M-1", "M-2"]);
    expect(plan.milestones.flatMap((m) => m.tasks.map((t) => `${t.id} ${t.status}`))).toEqual(["T-1 doing", "T-2 todo"]);
    expect(plan.milestones[0].files).toEqual(["add.py"]);
    expect(plan.layout).toEqual(["habit-tracker/", "├ add.py", "└ check.py"]);
  });

  it("keeps ids and statuses through a revision, and numbers new items after the old ones", () => {
    const first = mergeDraft(null, draft("add", "check"), context);
    first.milestones[0].tasks[0].status = "done";
    const revised = mergeDraft(first, draft("Add", "streaks"), context);
    expect(revised.milestones.map((m) => m.id)).toEqual(["M-1", "M-3"]);
    expect(revised.milestones[0].tasks[0]).toMatchObject({ id: "T-1", status: "done" });
    expect(revised.milestones[1].tasks[0]).toMatchObject({ id: "T-3", status: "todo" });
    expect(revised.createdAt).toBe(first.createdAt);
  });

  it("matches a renamed task by its id, keeping its status and ticked steps", () => {
    const first = mergeDraft(null, draft("add"), context);
    first.milestones[0].tasks[0] = { ...first.milestones[0].tasks[0], status: "done", steps: ["a", "b"], stepsDone: 1 };
    const renamed = draft("add");
    renamed.milestones[0].tasks[0] = { ...renamed.milestones[0].tasks[0], id: "T-1", title: "Add a habit to the list", steps: ["a", "b", "c"] };
    const task = mergeDraft(first, renamed, context).milestones[0].tasks[0];
    expect(task).toMatchObject({ id: "T-1", title: "Add a habit to the list", status: "done", stepsDone: 1 });
  });

  it("never leaves more steps ticked than the revised task has", () => {
    const first = mergeDraft(null, draft("add"), context);
    first.milestones[0].tasks[0] = { ...first.milestones[0].tasks[0], steps: ["a", "b", "c"], stepsDone: 3 };
    const shorter = draft("add");
    shorter.milestones[0].tasks[0].steps = ["a"];
    expect(mergeDraft(first, shorter, context).milestones[0].tasks[0].stepsDone).toBe(1);
  });

  it("ignores an id the old plan never had", () => {
    const first = mergeDraft(null, draft("add"), context);
    const invented = draft("add", "check");
    invented.milestones[1].tasks[0].id = "T-99";
    expect(mergeDraft(first, invented, context).milestones[1].tasks[0].id).toBe("T-2");
  });

  it("puts back a finished task the model left out", () => {
    const first = mergeDraft(null, draft("add", "check"), context);
    first.milestones[1].tasks[0].status = "done";
    const revised = mergeDraft(first, draft("add", "streaks"), context);
    // "check" is gone, so its finished task joins the first milestone, ahead of the others.
    expect(revised.milestones[0].tasks.map((t) => `${t.id} ${t.status}`)).toEqual(["T-2 done", "T-1 doing"]);
  });

  it("gives a milestone without tasks one task of its own", () => {
    const empty = { ...draft("add"), milestones: [{ id: "", name: "add", learn: "lists", marks: [], files: [], tasks: [] }] };
    expect(mergeDraft(null, empty, context).milestones[0].tasks[0].title).toBe("add");
  });
});

describe("layoutLines", () => {
  it("draws nested folders", () => {
    expect(layoutLines("app", ["main.py", "tests/test_a.py", "tests/test_b.py", "README.md"])).toEqual([
      "app/",
      "├ main.py",
      "├ tests/",
      "│ ├ test_a.py",
      "│ └ test_b.py",
      "└ README.md",
    ]);
  });

  it("marks empty folders", () => {
    expect(layoutLines("app", ["data/"])).toEqual(["app/", "└ data/"]);
  });
});
