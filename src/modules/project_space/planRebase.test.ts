/** Tests for planRebase.ts: an unsaved plan revision survives edits made on other screens. */
import { describe, expect, it } from "vitest";
import { Milestone, Plan, Task, emptyPlan } from "./plan";
import { hasUnsavedChanges, rebaseDraft } from "./planRebase";

/** A task with an id, a title and a status. */
function task(id: string, title: string, status: Task["status"] = "todo", steps: string[] = []): Task {
  return { id, title, what: "", doneWhen: [], steps, files: [], learn: [], status };
}

/** A milestone with an id and tasks. */
function milestone(id: string, name: string, tasks: Task[], doneAt?: string): Milestone {
  return { id, name, learn: "", files: [], tasks, ...(doneAt ? { doneAt } : {}) };
}

/** A plan with these milestones. */
function planOf(title: string, milestones: Milestone[]): Plan {
  return { ...emptyPlan("habits", new Date(2026, 10, 1)), title, milestones };
}

/** The saved plan the draft started from: two milestones, three open tasks. */
const base = planOf("Habits", [
  milestone("M-1", "Add habits", [task("T-1", "Add a habit"), task("T-2", "List habits")]),
  milestone("M-2", "Save habits", [task("T-3", "Save to file")]),
]);

/** The person's revision: renamed, T-2 reworded, T-3 removed, a new T-4. */
const draft = planOf("Habits, revised", [
  milestone("M-1", "Add habits", [task("T-1", "Add a habit"), task("T-2", "Show all habits")]),
  milestone("M-2", "Save habits", [task("T-4", "Save as JSON")]),
]);

describe("rebaseDraft", () => {
  it("keeps the revision and takes the progress made elsewhere", () => {
    const latest = { ...base, notes: "use json", learned: ["lists"] };
    latest.milestones = [milestone("M-1", "Add habits", [task("T-1", "Add a habit", "done"), { ...task("T-2", "List habits", "doing", ["a", "b"]), stepsDone: 1 }]), base.milestones[1]];
    const result = rebaseDraft(draft, base, latest);
    expect(result.title).toBe("Habits, revised");
    expect(result.milestones[0].tasks.map((t) => [t.title, t.status])).toEqual([["Add a habit", "done"], ["Show all habits", "doing"]]);
    // The draft's T-2 has no steps, so no ticked steps can be carried over.
    expect(result.milestones[0].tasks[1].stepsDone).toBeUndefined();
    expect(result.milestones[1].tasks.map((t) => t.id)).toEqual(["T-4"]);
    expect(result.notes).toBe("use json");
    expect(result.learned).toEqual(["lists"]);
  });

  it("brings in a task added elsewhere, in its own milestone", () => {
    const latest = { ...base, milestones: [{ ...base.milestones[0], tasks: [...base.milestones[0].tasks, task("T-5", "Delete a habit")] }, base.milestones[1]] };
    const result = rebaseDraft(draft, base, latest);
    expect(result.milestones[0].tasks.map((t) => t.id)).toEqual(["T-1", "T-2", "T-5"]);
  });

  it("keeps a removed task removed, unless it was finished meanwhile", () => {
    expect(rebaseDraft(draft, base, base).milestones[1].tasks.map((t) => t.id)).toEqual(["T-4"]);
    const finished = { ...base, milestones: [base.milestones[0], milestone("M-2", "Save habits", [task("T-3", "Save to file", "done")])] };
    expect(rebaseDraft(draft, base, finished).milestones[1].tasks.map((t) => t.id)).toEqual(["T-4", "T-3"]);
  });

  it("dates a milestone done only while all its tasks are done", () => {
    const doneAt = new Date(2026, 10, 5).toISOString();
    const latest = { ...base, milestones: [milestone("M-1", "Add habits", [task("T-1", "a", "done"), task("T-2", "b", "done")], doneAt), base.milestones[1]] };
    expect(rebaseDraft(draft, base, latest).milestones[0].doneAt).toBe(doneAt);
    expect(rebaseDraft(draft, base, latest).milestones[1].doneAt).toBeUndefined();
  });
});

describe("hasUnsavedChanges", () => {
  it("is true only when the draft differs from the saved plan", () => {
    expect(hasUnsavedChanges(draft, base)).toBe(true);
    expect(hasUnsavedChanges({ ...base }, base)).toBe(false);
    expect(hasUnsavedChanges(null, base)).toBe(false);
    expect(hasUnsavedChanges(draft, null)).toBe(true);
  });
});
