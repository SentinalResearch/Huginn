/** Tests for prompts.ts. */
import { describe, expect, it } from "vitest";
import { MAX_CONTEXT_CHARS, mentorSystemPrompt, plannerSystemPrompt, trimCode } from "./prompts";

describe("prompts", () => {
  const context = { fileName: "habits.py", language: "Python", code: "def add(): pass" };

  it("include the open file", () => {
    expect(mentorSystemPrompt(context)).toContain("habits.py (Python)");
    expect(plannerSystemPrompt(context)).toContain("def add(): pass");
  });

  it("say when no file is open", () => {
    expect(mentorSystemPrompt(null)).toContain("No file is open");
  });

  it("the mentor guides rather than takes over", () => {
    expect(mentorSystemPrompt(null)).toContain("Guide first");
  });
});

describe("trimCode", () => {
  it("leaves short files alone and marks cut long ones", () => {
    expect(trimCode("x = 1")).toBe("x = 1");
    const long = trimCode("x".repeat(MAX_CONTEXT_CHARS + 50));
    expect(long.endsWith("(rest of the file not shown)")).toBe(true);
  });
});
