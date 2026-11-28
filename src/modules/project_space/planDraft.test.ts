/** Tests for planDraft.ts: reading the planner's JSON, even when a small model wraps it badly. */
import { describe, expect, it } from "vitest";
import { cleanPath, extractJsonObject, parsePlanReply, planSummary, planToDraftJson, splitMarks } from "./planDraft";
import { mergeDraft } from "./planMerge";

/** A good reply, as the prompt asks for it. */
const GOOD = JSON.stringify({
  title: "A habit tracker for the command line",
  sessions: 6,
  milestones: [
    { name: "Add and list habits", learn: "Functions and **lists**", files: ["main.py", "habits.py"], tasks: [{ title: "Add a habit", files: ["habits.py"] }] },
    { name: "Check in each day", learn: "**Dates** and dictionaries", files: ["storage.py"], tasks: ["Save a check-in"] },
  ],
  layout: ["main.py", "habits.py", "storage.py", "tests/"],
  suggestions: ["Make streaks optional", "Add reminders"],
});

describe("finding the JSON", () => {
  it("reads plain JSON", () => {
    expect(extractJsonObject('{"a": 1}')).toEqual({ a: 1 });
  });

  it("reads JSON inside prose, fences and thinking tags", () => {
    const reply = `<think>maybe {"no": true}</think>Sure! Here it is:\n\`\`\`json\n{"a": "x}"}\n\`\`\`\nHope that helps.`;
    expect(extractJsonObject(reply)).toEqual({ a: "x}" });
  });

  it("repairs trailing commas", () => {
    expect(extractJsonObject('{"a": [1, 2,],}')).toEqual({ a: [1, 2] });
  });

  it("returns null when there is no object", () => {
    expect(extractJsonObject("I could not do that.")).toBeNull();
    expect(extractJsonObject('{"a": ')).toBeNull();
  });
});

describe("reading a plan", () => {
  it("cleans every field", () => {
    const draft = parsePlanReply(GOOD)!;
    expect(draft.title).toBe("A habit tracker for the command line");
    expect(draft.sessions).toBe(6);
    expect(draft.milestones[0]).toMatchObject({ learn: "Functions and lists", marks: ["lists"] });
    expect(draft.milestones[1].tasks[0].title).toBe("Save a check-in");
    expect(draft.layout).toEqual(["main.py", "habits.py", "storage.py", "tests/"]);
    expect(draft.suggestions).toHaveLength(2);
  });

  it("accepts near-miss field names and falls back to milestone files for the layout", () => {
    const draft = parsePlanReply('{"plan": {"goals": [{"title": "Show streaks", "files": "streaks.py, ./main.py"}], "sessions": "about 4"}}')!;
    expect(draft.milestones[0].name).toBe("Show streaks");
    expect(draft.sessions).toBe(4);
    expect(draft.layout).toEqual(["streaks.py", "main.py"]);
  });

  it("rejects a plan with no usable milestone", () => {
    expect(parsePlanReply('{"title": "x", "milestones": [{"learn": "y"}]}')).toBeNull();
    expect(parsePlanReply("no json here")).toBeNull();
  });

  it("drops long suggestions, which are sentences, not chips", () => {
    const draft = parsePlanReply('{"milestones": [{"name": "a"}], "suggestions": ["Short one", "' + "x".repeat(80) + '"]}')!;
    expect(draft.suggestions).toEqual(["Short one"]);
  });
});

describe("helpers", () => {
  it("cleans paths copied from a drawn tree", () => {
    expect(cleanPath("├ main.py  # entry")).toBe("main.py");
    expect(cleanPath("/tests/test_a.py")).toBe("tests/test_a.py");
    expect(cleanPath("../secret.py")).toBe("");
  });

  it("splits marked words", () => {
    expect(splitMarks("**Dates** and dictionaries")).toEqual({ text: "Dates and dictionaries", marks: ["Dates"] });
  });

  it("writes the current plan back in the model's shape, with marks", () => {
    const plan = mergeDraft(null, parsePlanReply(GOOD)!, { idea: "habits", rootName: "habit-tracker", now: new Date(0) });
    const again = parsePlanReply(planToDraftJson(plan))!;
    expect(again.milestones[0].marks).toEqual(["lists"]);
    expect(planSummary(plan)).toContain("1. Add and list habits: Functions and lists");
    expect(planSummary(null)).toBeNull();
  });

  it("sends ids and task statuses back, and reads the ids the model copies", () => {
    const plan = mergeDraft(null, parsePlanReply(GOOD)!, { idea: "habits", rootName: "habit-tracker", now: new Date(0) });
    const json = JSON.parse(planToDraftJson(plan));
    expect(json.milestones[0]).toMatchObject({ id: "M-1" });
    expect(json.milestones[0].tasks[0]).toMatchObject({ id: "T-1", status: "doing" });
    const again = parsePlanReply(planToDraftJson(plan))!;
    expect(again.milestones[0].id).toBe("M-1");
    expect(again.milestones[0].tasks[0].id).toBe("T-1");
  });
});
