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
    remove: [],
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
    const revised = mergeDraft(first, { ...draft("Add", "streaks"), remove: ["M-2"] }, context);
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

  it("never removes a finished task, even when its milestone goes", () => {
    const first = mergeDraft(null, draft("add", "check"), context);
    first.milestones[1].tasks[0].status = "done";
    const revised = mergeDraft(first, { ...draft("add", "streaks"), remove: ["check"] }, context);
    // "check" is gone, so its finished task joins the first milestone, ahead of the others.
    expect(revised.milestones[0].tasks.map((t) => `${t.id} ${t.status}`)).toEqual(["T-2 done", "T-1 doing"]);
  });

  it("gives a milestone without tasks one task of its own", () => {
    const empty = { ...draft("add"), milestones: [{ id: "", name: "add", learn: "lists", marks: [], files: [], tasks: [] }] };
    expect(mergeDraft(null, empty, context).milestones[0].tasks[0].title).toBe("add");
  });
});

/** A draft that changes nothing yet; tests add the one thing the model sent. */
const nothing: PlanDraft = { title: "", sessions: null, milestones: [], layout: [], suggestions: [], remove: [] };
/** A milestone as the model sends it when it only renames it. */
const renamed = (id: string, name: string) => ({ id, name, learn: "", marks: [], files: [], tasks: [] });

describe("a revision that sends only what changes", () => {
  const first = mergeDraft(null, draft("add", "check", "streaks"), context);

  it("keeps every milestone and task it left out, in place", () => {
    const plan = mergeDraft(first, { ...nothing, milestones: [renamed("M-2", "Check in")] }, context);
    expect(plan.milestones.map((m) => m.name)).toEqual(["add", "Check in", "streaks"]);
    expect(plan.milestones[1].tasks).toEqual(first.milestones[1].tasks);
    expect(plan.milestones[1].learn).toBe("x");
    expect(plan.layoutFiles).toEqual(first.layoutFiles);
    expect(plan.title).toBe("Habits");
  });

  it("changes one field of one task and keeps the rest of it", () => {
    const task = { id: "T-2", title: "", what: "New words", doneWhen: [], steps: [], learn: [], files: [] };
    const plan = mergeDraft(first, { ...nothing, milestones: [{ ...renamed("M-2", ""), tasks: [task] }] }, context);
    expect(plan.milestones[1]).toMatchObject({ name: "check", tasks: [{ title: "check task", what: "New words", files: ["check.py"] }] });
  });

  it("adds a new milestone last, or after the one the model put before it", () => {
    const last = mergeDraft(first, draft("reminders"), context);
    expect(last.milestones.map((m) => m.name)).toEqual(["add", "check", "streaks", "reminders"]);
    expect(last.layoutFiles).toEqual(["add.py", "check.py", "streaks.py", "reminders.py"]);
    const between = mergeDraft(first, draft("add", "reminders"), context);
    expect(between.milestones.map((m) => m.name)).toEqual(["add", "reminders", "check", "streaks"]);
  });

  it("follows a new order when the model sends every milestone", () => {
    expect(mergeDraft(first, draft("streaks", "add", "check"), context).milestones.map((m) => m.name)).toEqual(["streaks", "add", "check"]);
  });

  it("removes only what it says to remove: milestones, tasks and files, by id or name", () => {
    const plan = mergeDraft(first, { ...nothing, remove: ["M-1", "Streaks Task", "add.py"] }, context);
    const copiedLine = mergeDraft(first, { ...nothing, remove: ["M-2 check"] }, context);
    expect(copiedLine.milestones.map((m) => m.name)).toEqual(["add", "streaks"]);
    // "streaks" had one task; without it there is nothing left to do there.
    expect(plan.milestones.map((m) => m.name)).toEqual(["check"]);
    expect(plan.layoutFiles).toEqual(["check.py", "streaks.py"]);
  });

  it("adds a new milestone that came with another one's id, instead of renaming that one", () => {
    const [reminders] = draft("reminders").milestones;
    const plan = mergeDraft(first, { ...nothing, milestones: [{ ...reminders, id: "M-3" }] }, context);
    expect(plan.milestones.map((m) => `${m.id} ${m.name}`)).toEqual(["M-1 add", "M-2 check", "M-3 streaks", "M-4 reminders"]);
  });

  it("gives a new milestone a task when the model forgot the task's title", () => {
    const untitled = { id: "T-9", title: "", what: "An email is sent.", doneWhen: [], steps: [], learn: [], files: [] };
    const plan = mergeDraft(first, { ...nothing, milestones: [{ ...renamed("M-9", "reminders"), tasks: [untitled] }] }, context);
    expect(plan.milestones[3].tasks.map((t) => t.title)).toEqual(["reminders"]);
  });

  it("doesn't believe a rename that also removes most of the plan", () => {
    const plan = mergeDraft(first, { ...nothing, milestones: [renamed("M-1", "Start here")], remove: ["M-1", "M-2", "M-3"] }, context);
    expect(plan.milestones.map((m) => m.name)).toEqual(["Start here", "check", "streaks"]);
  });

  it("moves a task to another milestone without leaving a copy behind", () => {
    const moved = { id: "T-3", title: "", what: "", doneWhen: [], steps: [], learn: [], files: [] };
    const plan = mergeDraft(first, { ...nothing, milestones: [{ ...renamed("M-1", ""), tasks: [moved] }] }, context);
    expect(plan.milestones.map((m) => m.tasks.map((t) => t.id))).toEqual([["T-1", "T-3"], ["T-2"]]);
  });

  it("can replace the whole unfinished plan, but never leaves it empty", () => {
    expect(mergeDraft(first, { ...draft("quiz"), remove: ["M-1", "M-2", "M-3"] }, context).milestones.map((m) => m.name)).toEqual(["quiz"]);
    expect(mergeDraft(first, { ...nothing, remove: ["M-1", "M-2", "M-3"] }, context).milestones).toEqual(first.milestones);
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
