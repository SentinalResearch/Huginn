/** Tests for closeData.ts and MarkedText's splitter: what the wrap-up page says. */
import { describe, expect, it } from "vitest";
import { builtList, codeLines, finalChecks, finishedOn, leadParts, skills, stats } from "./closeData";
import { finishedPlan, milestone, task, testRun } from "./fixtures.test-helpers";
import { markedPieces } from "./MarkedText";

const passing = { tests: testRun(3, 0), testsRunning: false, problems: [], uncommitted: 0, branch: "main", review: "passed" as const };

describe("close page data", () => {
  it("passes every final check for a finished, clean, committed project", () => {
    const lines = finalChecks({ plan: finishedPlan(), ...passing });
    expect(lines.map((l) => [l.label, l.detail, l.ok])).toEqual([
      ["Both milestones", "2 / 2", true],
      ["Tests pass", "3", true],
      ["No Ruff problems", "0", true],
      ["Everything committed", "main", true],
      ["Large-model review", "passed", true],
    ]);
  });

  it("says plainly which checks do not pass", () => {
    const plan = { ...finishedPlan(), milestones: [...finishedPlan().milestones, milestone("M-3", "Save", [task("T-3", "Save")])] };
    const lines = finalChecks({ ...passing, plan, tests: testRun(2, 1), problemsNote: "Ruff is not installed", uncommitted: 3, review: "needs work" });
    expect(lines.map((l) => [l.detail, l.ok])).toEqual([["2 / 3", false], ["1 failing", false], ["not checked", false], ["3 not committed", false], ["needs work", false]]);
    expect(finalChecks({ ...passing, plan, tests: null }).at(1)?.detail).toBe("none run");
  });

  it("lists what was built and learned, with an explained bar rule", () => {
    expect(builtList(finishedPlan())).toEqual(["Add people", "Equal share"]);
    expect(skills(finishedPlan())).toEqual([
      { concept: "dicts", start: 0, now: 1 },
      { concept: "functions", start: 0, now: 1 },
      { concept: "pytest", start: 0, now: 1 },
    ]);
    expect(leadParts(finishedPlan())).toEqual({ sentence: "2 milestones and 2 tasks.", concepts: ["dicts", "functions", "pytest"] });
    expect(finishedOn(finishedPlan())).toBe("Nov 5");
  });

  it("counts only what can be measured", () => {
    expect(stats(finishedPlan(), null, 120).map((s) => s.label)).toEqual(["lines of Python", "tasks done", "milestones", "concepts"]);
    expect(stats(finishedPlan(), testRun(4, 0), null)[0].value).toBe("…");
    expect(codeLines("a = 1\n\n  \nb = 2\n")).toBe(2);
  });

  it("splits mentor text into marks and code", () => {
    expect(markedPieces("Try ==classes== for `Split`.")).toEqual([
      { kind: "text", text: "Try " },
      { kind: "mark", text: "classes" },
      { kind: "text", text: " for " },
      { kind: "code", text: "Split" },
      { kind: "text", text: "." },
    ]);
  });
});
