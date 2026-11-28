/** Tests for newTask.ts: turning one sentence into a task through the model. */
import { describe, expect, it } from "vitest";
import { planWith } from "./fixtures.test-helpers";
import { newTaskPrompt, parseTaskReply, plainTask } from "./newTask";

describe("new task from a sentence", () => {
  it("asks for JSON only and names the project's files", () => {
    const messages = newTaskPrompt({ ...planWith([]), layoutFiles: ["habits.py"] }, "Check in", "Stop two check-ins a day");
    expect(messages[0].content).toContain("JSON object only");
    expect(messages[1].content).toContain("habits.py");
    expect(messages[1].content).toContain("Stop two check-ins a day");
  });

  it("reads a fenced reply and keeps only clean strings", () => {
    const reply = 'Here you go:\n```json\n{"title":"One check-in a day","what":"Twice keeps one date.","doneWhen":["Runs twice, one date",3],"steps":["Look up today"],"files":["./habits.py"],"learn":["sets"]}\n```';
    expect(parseTaskReply(reply, "x")).toEqual({
      title: "One check-in a day",
      what: "Twice keeps one date.",
      doneWhen: ["Runs twice, one date"],
      steps: ["Look up today"],
      files: ["habits.py"],
      learn: ["sets"],
    });
  });

  it("falls back to the sentence when the reply has no title or no JSON", () => {
    expect(parseTaskReply('{"steps":[]}', "Show streaks")?.title).toBe("Show streaks");
    expect(parseTaskReply("Sorry, I can't.", "Show streaks")).toBeNull();
    expect(plainTask("  Show streaks ")).toMatchObject({ title: "Show streaks", what: "Show streaks", steps: [] });
  });
});
