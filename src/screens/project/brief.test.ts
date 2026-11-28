/** Tests for brief.ts: the mentor's brief on the Project page. */
import { describe, expect, it } from "vitest";
import { milestone, planWith, run, task } from "./fixtures.test-helpers";
import { briefFacts, briefPrompt, briefSegments, clipWords } from "./brief";

describe("mentor brief", () => {
  it("sums up the state, which is also the cache key", () => {
    const plan = planWith([milestone("M-1", "Check in", [task("T-1", "Save", { status: "done" }), task("T-2", "Load")])]);
    const facts = briefFacts(plan, run([["test_load", "t.py", false]]), { files: 2, added: 5, removed: 1 });
    expect(facts).toContain("Milestone 1 of 1: Check in (1 of 2 tasks done)");
    expect(facts).toContain("Next task: Load");
    expect(facts).toContain("Tests: 0 pass, 1 fail (test_load)");
    expect(briefFacts(plan, null, null)).not.toBe(facts);
    expect(briefPrompt(facts)[0].content).toContain("at most 60 words");
  });

  it("draws marks and code, and clips long answers", () => {
    expect(briefSegments("Fix it, because ==streaks read it== in `load()`.")).toEqual([
      { kind: "text", text: "Fix it, because " },
      { kind: "mark", text: "streaks read it" },
      { kind: "text", text: " in " },
      { kind: "code", text: "load()" },
      { kind: "text", text: "." },
    ]);
    expect(clipWords("one two three", 2)).toBe("one two…");
    expect(clipWords("one two", 2)).toBe("one two");
  });
});
