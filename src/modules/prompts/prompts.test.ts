/** Tests for prompts.ts. */
import { describe, expect, it } from "vitest";
import { directionReminder, anotherWayPrompt, hintLadderPrompt, mentorSystemPrompt, numberLines, plannerSystemPrompt } from "./prompts";

describe("prompts", () => {
  const context = { fileName: "habits.py", language: "Python", code: "def add(): pass" };

  it("include the open file", () => {
    expect(mentorSystemPrompt(context)).toContain("habits.py (Python)");
    expect(plannerSystemPrompt(context)).toContain("def add(): pass");
  });

  it("say when no file is open", () => {
    expect(mentorSystemPrompt(null)).toContain("No file is open");
  });

  it("the mentor reads the person's own file in either mode", () => {
    for (const mode of ["build", "learn"] as const) expect(mentorSystemPrompt(null, { mode })).toContain("Never ask them to paste");
  });
});

describe("a file too long for the model", () => {
  const code = Array.from({ length: 900 }, (_, i) => `value_${i + 1} = compute(${i + 1})`).join("\n");

  it("is cut around the cursor, saying what is left out", () => {
    const prompt = mentorSystemPrompt({ fileName: "a.py", language: "Python", code, cursorLine: 850, maxTokens: 500 });
    expect(prompt).toContain("850| value_850 =");
    expect(prompt).toContain("… (lines 1 to ");
    expect(prompt).not.toContain("value_100 =");
  });

  it("shows the lines just changed when looking for another way", () => {
    expect(anotherWayPrompt({ fileName: "a.py", code, changed: { from: 850, to: 852 } })[1].content).toContain("852| value_852 =");
  });

  it("is only named when there is no room at all", () => {
    expect(mentorSystemPrompt({ fileName: "a.py", language: "Python", code, maxTokens: 0 })).toContain("no room to show it");
  });
});

describe("mentor extras", () => {
  it("adds the cursor line, the task and the terminal when given", () => {
    const prompt = mentorSystemPrompt(
      { fileName: "habits.py", language: "Python", code: "x = 1", cursorLine: 16 },
      { task: "T-7 Check in a habit", terminal: "FAILED test_checkin_new_habit: KeyError" },
    );
    expect(prompt).toContain("The cursor is on line 16.");
    expect(prompt).toContain("T-7 Check in a habit");
    expect(prompt).toContain("KeyError");
  });

  it("leaves out empty extras", () => {
    expect(mentorSystemPrompt(null, { task: "", terminal: "" })).not.toContain("Latest tests");
    expect(mentorSystemPrompt(null, { terminalOutput: "" })).not.toContain("terminal showed");
  });

  it("sends recent terminal output, such as a traceback", () => {
    const prompt = mentorSystemPrompt(null, { terminalOutput: "$ python tracker.py\nKeyError: 'walk'" });
    expect(prompt).toContain("terminal showed lately");
    expect(prompt).toContain("KeyError: 'walk'");
  });

  it("never writes the finished code in Learn mode", () => {
    expect(mentorSystemPrompt(null, { mode: "learn" })).toContain("learning mode: never write the finished code");
  });

  it("points the way in words when asked where to start, in either mode", () => {
    // Asked "Where should I start?", the Mentor used to write the whole task and its tests.
    const build = mentorSystemPrompt(null, { mode: "build" });
    expect(build).toContain("ask for direction, not for code");
    expect(build).toContain("Write a whole file, a whole task or its tests only when they ask you to write it");
    expect(mentorSystemPrompt(null, { mode: "learn" })).toContain("name one file and the first function");
  });

  it("repeats that beside the question, unless the person wants code", () => {
    for (const question of ["Where should i start with data ? and other stuff.", "how do I begin?", "What should I do next?", "what's next", "What do I do now?"]) expect(directionReminder(question), question).toContain("no code");
    for (const question of ["How do I save the habits?", "write data.py for me", "Where do I start? Show me the code", "What is the next() function?", "what is the first argument of open?", "why does line 4 fail"]) expect(directionReminder(question), question).toBe("");
  });

  it("answers directly with working code in Build mode, the default", () => {
    for (const prompt of [mentorSystemPrompt(null, { mode: "build" }), mentorSystemPrompt(null)]) {
      expect(prompt).toContain("Answer directly");
      expect(prompt).toContain("name the exact function or module");
      // The file is shown numbered ("9| def save"); answers must not copy those marks into code.
      expect(prompt).toContain("never put line numbers or `|` marks inside a code block");
      expect(prompt).not.toContain("never write the finished code");
    }
  });
});

describe("numberLines", () => {
  it("numbers every line, padded to the same width", () => {
    const code = Array.from({ length: 10 }, (_, i) => `line${i + 1}`).join("\n");
    const numbered = numberLines(code).split("\n");
    expect(numbered[0]).toBe(" 1| line1");
    expect(numbered[9]).toBe("10| line10");
  });
});

describe("hintLadderPrompt", () => {
  it("asks for four graded hints as JSON and passes the failure on", () => {
    const [system, user] = hintLadderPrompt({ context: null, terminal: "FAILED test_x", task: "", question: "" });
    expect(system.content).toContain('{"hints"');
    expect(system.content).toContain("A nudge");
    expect(user.content).toContain("FAILED test_x");
    expect(system.content).toContain("the fix must make that test pass");
  });

  it("keeps the last rung in words in Learn mode", () => {
    const [learning] = hintLadderPrompt({ context: null, terminal: "", task: "", question: "", mode: "learn" });
    const [free] = hintLadderPrompt({ context: null, terminal: "", task: "", question: "" });
    expect(learning.content).toContain("without writing the code");
    expect(free.content).toContain("at most 3 lines of code");
  });
});

describe("anotherWayPrompt", () => {
  it("asks for strict JSON about the lines just changed", () => {
    const [system, user] = anotherWayPrompt({ fileName: "habits.py", code: "a\nb", changed: { from: 2, to: 2 } });
    expect(system.content).toContain('{"found": false}');
    expect(user.content).toContain("2| b");
    expect(user.content).toContain("lines 2 to 2");
    expect(system.content).toContain("Never fix a bug or a failing test");
  });
});

describe("the Mentor always has the file", () => {
  it("is told never to ask for pasted code, and reminded in the newest message", async () => {
    const { mentorSystemPrompt, fileReminder } = await import("./prompts");
    const context = { fileName: "data_loader.py", language: "Python", code: "x = 1" };
    expect(mentorSystemPrompt(context)).toContain("Never ask them to paste");
    expect(fileReminder(context)).toContain("data_loader.py");
    expect(fileReminder(null)).toBe("");
  });
});
