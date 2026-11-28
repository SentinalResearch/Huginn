/** Tests for projectText.ts: the sentences and lists the Project page writes. */
import { describe, expect, it } from "vitest";
import { milestone, planWith, run, task } from "./fixtures.test-helpers";
import { headline, lead, learnedChips, overline, planActivity, relativeDay, roadLine, standing } from "./projectText";

const habits = () =>
  planWith([
    milestone("M-1", "Add habits", [task("T-1", "Add a habit", { status: "done", learn: ["dicts"] })], { doneAt: new Date(2026, 10, 26, 12).toISOString() }),
    milestone("M-2", "Check in", [
      task("T-2", "Store dates", { status: "done" }),
      task("T-3", "Save a check-in", { status: "doing", files: ["habits.py"], learn: ["setdefault"] }),
      task("T-4", "One per day"),
    ], { learn: "dates" }),
    milestone("M-3", "Streaks", [task("T-5", "Count"), task("T-6", "Show")], { learn: "date math" }),
  ]);

describe("project page text", () => {
  it("says where the person is", () => {
    expect(overline("habit-tracker", habits())).toBe("habit-tracker · Milestone 2 of 3");
    expect(headline(habits())).toBe("Halfway through the second milestone.");
    expect(lead(habits(), null)).toBe("Next is save a check-in.");
    expect(lead(habits(), run([["test_a", "t.py", false]]))).toBe("Next is save a check-in. 1 test fails first.");
  });

  it("writes each milestone's small line on the road", () => {
    const plan = habits();
    expect(roadLine(plan.milestones[0], false)).toBe("Done · Nov 26");
    expect(roadLine(plan.milestones[1], true)).toBe("1 of 3 · dates");
    expect(roadLine(plan.milestones[2], false)).toBe("2 tasks · new: date math");
  });

  it("splits tasks into works now and still missing, tagging progress and failing tests", () => {
    const result = standing(habits(), run([["test_save", "habits.py", false], ["test_add", "tests/a.py", true]]));
    expect([result.done, result.working, result.missing]).toEqual([2, 1, 3]);
    expect(result.works.map((w) => w.title)).toEqual(["Add a habit", "Store dates", "1 test passes"]);
    expect(result.stillMissing[0]).toEqual({ title: "Save a check-in", where: "M2", tone: "e", label: "test fails" });
  });

  it("lists learned concepts and marks this milestone's as new", () => {
    expect(learnedChips(habits())).toEqual([{ concept: "dicts", isNew: false }]);
    const plan = { ...habits(), learned: ["setdefault"] };
    expect(learnedChips(plan)).toEqual([{ concept: "setdefault", isNew: true }, { concept: "dicts", isNew: false }]);
  });

  it("writes activity from finished milestones", () => {
    const today = new Date(2026, 10, 27, 9);
    expect(planActivity(habits(), today)).toEqual([{ text: "Milestone 1 done", when: "yesterday" }]);
    expect(relativeDay(new Date(2026, 10, 20).toISOString(), today)).toBe("Nov 20");
  });
});
