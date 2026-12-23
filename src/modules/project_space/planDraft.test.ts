/** Tests for planDraft.ts: reading the planner's JSON, even when a small model wraps it badly. */
import { describe, expect, it } from "vitest";
import { extractJsonObject } from "./modelJson";
import { cleanPath, parsePlanReply, planForRevision, planSummary, splitMarks } from "./planDraft";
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

  it("accepts a revision that only renames the plan or removes something, but not as a first plan", () => {
    expect(parsePlanReply('{"title": "Streaks"}', true)).toMatchObject({ title: "Streaks", milestones: [] });
    expect(parsePlanReply('{"remove": ["T-4"]}', true)?.remove).toEqual(["T-4"]);
    expect(parsePlanReply('{"milestones": [{"id": "M-2", "tasks": [{"id": "T-3", "what": "x"}]}]}', true)?.milestones[0].tasks[0].id).toBe("T-3");
    expect(parsePlanReply('{"title": "Streaks"}')).toBeNull();
    expect(parsePlanReply("{}", true)).toBeNull();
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

  const plan = mergeDraft(null, parsePlanReply(GOOD)!, { idea: "habits", rootName: "habit-tracker", now: new Date(0) });

  it("sums the plan up for the chat, a line per milestone", () => {
    expect(planSummary(plan)).toContain("1. Add and list habits: Functions and lists");
    expect(planSummary(null)).toBeNull();
  });

  it("shows the plan to revise as lines with ids, and finished work marked", () => {
    const [first, second] = plan.milestones;
    const task = { ...first.tasks[0], status: "done" as const, what: "add keeps the habit." };
    const text = planForRevision({ ...plan, milestones: [{ ...first, tasks: [task] }, second] }, true);
    expect(text).toContain("M-1 Add and list habits\n  T-1 (done) Add a habit: add keeps the habit.\nM-2 Check in each day");
    expect(planForRevision({ ...plan, milestones: [{ ...first, tasks: [task] }] }, false)).not.toContain("keeps the habit");
  });
});
