/** Tests for wrapUp.ts: the mentor's final review, brief and next ideas. */
import { describe, expect, it } from "vitest";
import { finishedPlan, testRun } from "./fixtures.test-helpers";
import { codeBlock, parseWrapUp, wrapUpFacts, wrapUpPrompt } from "./wrapUp";

describe("wrap-up", () => {
  it("sends the facts and the code, cut to a safe size", () => {
    const facts = wrapUpFacts(finishedPlan(), testRun(3, 0), [], 0);
    expect(facts).toContain("1. Enter expenses (done)");
    expect(facts).toContain("Tests: 3 pass, 0 fail");
    const messages = wrapUpPrompt(facts, [{ path: "split.py", text: "def split(): ..." }]);
    expect(messages[0].content).toContain("JSON object only");
    expect(messages[1].content).toContain("--- split.py ---");
    const huge = codeBlock([{ path: "a.py", text: "x = 1\n".repeat(5_000) }, { path: "b.py", text: "y" }]);
    expect(huge).toContain("--- a.py ---\nx = 1");
    expect(huge).toContain("(the rest is not shown)");
    expect(huge).toContain("(more files not shown)");
  });

  it("reads a good reply", () => {
    const reply = '```json\n{"verdict":"passed","reasons":["Tests cover rounding"],"brief":"Try ==classes== next.","next":[{"title":"v2","about":"Adds currencies."},{"title":"A web page"},{"about":"no title"}]}\n```';
    expect(parseWrapUp(reply)).toEqual({
      verdict: "passed",
      reasons: ["Tests cover rounding"],
      brief: "Try ==classes== next.",
      next: [{ title: "v2", about: "Adds currencies." }, { title: "A web page", about: "" }],
    });
  });

  it("never passes an unclear verdict, and returns null without JSON", () => {
    expect(parseWrapUp('{"verdict":"mostly passed"}')?.verdict).toBe("needs work");
    expect(parseWrapUp('{"reasons":"not a list"}')?.reasons).toEqual([]);
    expect(parseWrapUp("Looks great!")).toBeNull();
  });
});
