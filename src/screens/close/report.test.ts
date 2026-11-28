/** Tests for report.ts and docs.ts: the exported report and doc drafts. */
import { describe, expect, it } from "vitest";
import { finalChecks, stats } from "./closeData";
import { DOCS, docPrompt } from "./docs";
import { finishedPlan, testRun } from "./fixtures.test-helpers";
import { reportMarkdown } from "./report";

describe("report and docs", () => {
  it("writes the report as Markdown", () => {
    const plan = finishedPlan();
    const checks = finalChecks({ plan, tests: testRun(2, 0), testsRunning: false, problems: [], uncommitted: 0, branch: "main", review: "passed" });
    const wrapUp = { verdict: "passed" as const, reasons: ["Clean"], brief: "Try ==classes==.", next: [] };
    const text = reportMarkdown({ projectName: "budget-splitter", plan, checks, stats: stats(plan, null, 40), wrapUp, today: new Date(2026, 10, 12) });
    expect(text).toContain("# budget-splitter: project report");
    expect(text).toContain("- [x] Tests pass (2)");
    expect(text).toContain("1. Enter expenses, done Nov 3");
    expect(text).toContain("- Equal share");
    expect(text).toContain("Try **classes**.");
  });

  it("asks for a doc as plain Markdown about the real project", () => {
    const messages = docPrompt(DOCS[0], finishedPlan(), [{ path: "split.py", text: "def split(): ..." }]);
    expect(messages[0].content).toContain("Markdown file only");
    expect(messages[1].content).toContain("Budget splitter");
    expect(messages[1].content).toContain("split.py");
  });
});
