/** Tests for savedDraft.ts: bringing back an unsaved draft plan after a relaunch. */
import { describe, expect, it } from "vitest";
import { Plan, Task, emptyPlan } from "../../modules/project_space";
import { draftToRestore, draftToStore } from "./savedDraft";

/** A task with an id, a title and a status. */
function task(id: string, title: string, status: Task["status"] = "todo"): Task {
  return { id, title, what: "", doneWhen: [], steps: [], files: [], learn: [], status };
}

/** A one-milestone plan with these tasks. */
function planOf(title: string, tasks: Task[]): Plan {
  return { ...emptyPlan("habits", new Date(2026, 10, 1)), title, milestones: [{ id: "M-1", name: "Add habits", learn: "", files: [], tasks }] };
}

const saved = planOf("Habits", [task("T-1", "Add a habit")]);
const revised = planOf("Habits, revised", [task("T-1", "Add a habit"), task("T-2", "List habits")]);

describe("draftToStore", () => {
  it("keeps a draft only while it differs from the saved plan", () => {
    expect(draftToStore(revised, saved)).toEqual({ base: saved, draft: revised });
    expect(draftToStore(revised, null)).toEqual({ base: null, draft: revised });
    expect(draftToStore({ ...saved }, saved)).toBeNull();
    expect(draftToStore(null, saved)).toBeNull();
  });
});

describe("draftToRestore", () => {
  it("brings back a first draft that was never saved", () => {
    expect(draftToRestore({ base: null, draft: revised }, null)).toEqual(revised);
  });

  it("brings back a revision, with progress saved since merged in", () => {
    const latest = planOf("Habits", [task("T-1", "Add a habit", "done")]);
    const restored = draftToRestore({ base: saved, draft: revised }, latest);
    expect(restored?.title).toBe("Habits, revised");
    expect(restored?.milestones[0].tasks.map((t) => [t.id, t.status])).toEqual([["T-1", "done"], ["T-2", "todo"]]);
  });

  it("drops a first draft once a plan has been saved, and anything that isn't a draft", () => {
    expect(draftToRestore({ base: null, draft: revised }, saved)).toBeNull();
    expect(draftToRestore({ base: saved, draft: { ...saved } }, saved)).toBeNull();
    expect(draftToRestore(null, saved)).toBeNull();
    expect(draftToRestore({ draft: "nope" }, null)).toBeNull();
  });
});
