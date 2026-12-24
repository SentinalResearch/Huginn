/** Tests for conversation.ts. */
import { describe, expect, it } from "vitest";
import { estimateTokens } from "../prompts";
import { ChatTurn, HISTORY_TURNS, MentorQuestion, buildMessages, formatDuration, mentorMessages } from "./conversation";

const turn = (from: ChatTurn["from"], text: string, reasoning?: string): ChatTurn => ({ id: text, from, role: "mentor", text, reasoning });

describe("buildMessages", () => {
  it("starts with the system prompt and maps who said what", () => {
    const messages = buildMessages("SYS", [turn("you", "hi"), turn("assistant", "hello", "long thinking")]);
    expect(messages).toEqual([
      { role: "system", content: "SYS" },
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" },
    ]);
  });

  it("sends only the latest turns", () => {
    const turns = Array.from({ length: HISTORY_TURNS + 5 }, (_, i) => turn("you", `q${i}`));
    const messages = buildMessages("SYS", turns);
    expect(messages).toHaveLength(HISTORY_TURNS + 1);
    expect(messages[1].content).toBe("q5");
  });

  it("skips empty answers, such as one that was stopped before any text", () => {
    expect(buildMessages("SYS", [turn("you", "hi"), turn("assistant", "")])).toHaveLength(2);
  });
});

describe("mentorMessages", () => {
  const code = Array.from({ length: 900 }, (_, i) => `value_${i + 1} = compute(${i + 1})`).join("\n");
  const ask: MentorQuestion = {
    question: "Why does this fail?",
    files: [{ path: "b.py", text: code }],
    earlier: Array.from({ length: 9 }, (_, i) => turn(i % 2 ? "assistant" : "you", `turn ${i} ${"word ".repeat(300)}`)),
    context: { fileName: "a.py", language: "Python", code, cursorLine: 850 },
    extras: { terminal: "FAILED test_x" },
    contextTokens: 4096,
    answerTokens: 1500,
  };
  const size = (messages: { content: string }[]) => messages.reduce((sum, m) => sum + estimateTokens(m.content), 0);

  it("fits a small context window, keeping the question, the failure and the code at the cursor", () => {
    const messages = mentorMessages(ask);
    expect(size(messages)).toBeLessThan(4096 * 0.75);
    expect(messages[0].content).toContain("850| value_850");
    expect(messages[0].content).toContain("FAILED test_x");
    expect(messages[messages.length - 1].content).toContain("Why does this fail?");
    expect(messages[messages.length - 1].content).toContain("The file b.py");
  });

  it("sends the whole conversation and more code when the window is large", () => {
    const messages = mentorMessages({ ...ask, contextTokens: 32_768 });
    expect(messages).toHaveLength(11);
    expect(size(messages)).toBeGreaterThan(size(mentorMessages(ask)));
  });
});

describe("formatDuration", () => {
  it("uses ms under a second, seconds above", () => {
    expect(formatDuration(820)).toBe("820 ms");
    expect(formatDuration(3140)).toBe("3.1 s");
  });
});
