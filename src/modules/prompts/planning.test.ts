/** Tests for planning.ts: what the Planner is told on the Plan screen. */
import { describe, expect, it } from "vitest";
import { planChangeSystemPrompt, planChatSystemPrompt, planJsonSystemPrompt, planJsonUserMessage, starterFileSystemPrompt, starterFileUserMessage } from "./planning";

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

  it("asks for a pytest test per task and a tests file, and follows the chat", () => {
    const prompt = planJsonSystemPrompt();
    expect(prompt).toContain("name of a pytest test");
    expect(prompt).toContain("tests/test_<name>.py");
    expect(prompt).toContain("Follow what the Planner said");
  });

  it("asks for only the changes to an existing plan, with an example of each kind that is valid JSON", () => {
    const prompt = planChangeSystemPrompt();
    expect(prompt).toContain("Everything you leave out stays");
    const examples = prompt.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line));
    expect(examples).toHaveLength(4);
    expect(examples[1].remove).toEqual(["Write a shopping list"]);
  });

  it("includes the current plan only when revising", () => {
    expect(planJsonUserMessage("Student: hi", null)).not.toContain("Current plan");
    expect(planJsonUserMessage("Student: hi", 'M-1 Add')).toContain('Current plan:\nM-1 Add');
  });

  it("describes one starter file", () => {
    const message = starterFileUserMessage({ path: "habits.py", language: "Python", planTitle: "Habits", purpose: "Add habits", tasks: [] });
    expect(message).toContain("File: habits.py (Python)");
    expect(message).toContain("- (none yet)");
    expect(starterFileSystemPrompt()).toContain("Do not solve the tasks");
  });
});
