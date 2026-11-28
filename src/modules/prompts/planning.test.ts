/** Tests for planning.ts: what the Planner is told on the Plan screen. */
import { describe, expect, it } from "vitest";
import { planChatSystemPrompt, planJsonSystemPrompt, planJsonUserMessage, starterFileSystemPrompt, starterFileUserMessage } from "./planning";

describe("planning prompts", () => {
  it("tells the chat side whether a plan exists yet", () => {
    expect(planChatSystemPrompt(null)).toContain("There is no plan yet.");
    expect(planChatSystemPrompt("1. Add habits")).toContain("The plan so far:\n1. Add habits");
  });

  it("asks for JSON only, with an example that is valid JSON", () => {
    const prompt = planJsonSystemPrompt();
    expect(prompt).toContain("ONE JSON object");
    const example = prompt.slice(prompt.indexOf("{"));
    expect(JSON.parse(example).milestones).toHaveLength(1);
  });

  it("asks for a pytest test per task, a tests file, kept ids and kept finished tasks", () => {
    const prompt = planJsonSystemPrompt();
    expect(prompt).toContain("name of a pytest test");
    expect(prompt).toContain("tests/test_<name>.py");
    expect(prompt).toContain('Never drop a task whose status is "done"');
    expect(prompt).toContain("Follow what the Planner said");
  });

  it("includes the current plan only when revising", () => {
    expect(planJsonUserMessage("Student: hi", null)).not.toContain("Current plan");
    expect(planJsonUserMessage("Student: hi", '{"title":"x"}')).toContain('Current plan:\n{"title":"x"}');
  });

  it("describes one starter file", () => {
    const message = starterFileUserMessage({ path: "habits.py", language: "Python", planTitle: "Habits", purpose: "Add habits", tasks: [] });
    expect(message).toContain("File: habits.py (Python)");
    expect(message).toContain("- (none yet)");
    expect(starterFileSystemPrompt()).toContain("Do not solve the tasks");
  });
});
