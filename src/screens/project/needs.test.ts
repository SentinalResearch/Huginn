/** Tests for needs.ts: what the "Needs you" list shows. */
import { describe, expect, it } from "vitest";
import { milestone, planWith, run, task } from "./fixtures.test-helpers";
import { needsYou } from "./needs";

describe("needs you", () => {
  it("is empty when all is well", () => {
    expect(needsYou(run([["test_a", "a.py", true]]), { files: 0, added: 0, removed: 0 }, [], null)).toEqual([]);
  });

  it("lists failing tests, uncommitted work, problems and the mentor's tasks, in that order", () => {
    const plan = planWith([milestone("M-1", "One", [task("T-1", "Handle a missing file", { tag: "mentor found this" })])]);
    const problems = [{ file: "habits.py", line: 8, message: "Undefined name", source: "Ruff · error", severity: "error" as const }];
    const items = needsYou(run([["test_new", "t.py", false]]), { files: 3, added: 34, removed: 2 }, problems, plan);
    expect(items.map((i) => [i.title, i.detail, i.link])).toEqual([
      ["1 test fails", "test_new", "Open"],
      ["3 changes not committed", "+34 −2", "Commit…"],
      ["Undefined name", "habits.py:8", "See"],
      ["Handle a missing file", "mentor found this", "Open"],
    ]);
    expect(items[3].action).toEqual({ kind: "ticket", taskId: "T-1" });
  });

  it("links each item to its real place on the Code screen", () => {
    const problems = [{ file: "habits.py", line: 8, message: "Undefined name", source: "Ruff · error", severity: "error" as const }];
    const items = needsYou(run([["test_new", "t.py", false]]), { files: 3, added: 34, removed: 2 }, problems, null);
    expect(items.map((i) => i.action)).toEqual([
      { kind: "code", request: { kind: "test", file: "t.py", name: "test_new" } },
      { kind: "code", request: { kind: "commit" } },
      { kind: "code", request: { kind: "file", path: "habits.py", line: 8 } },
    ]);
  });
});
