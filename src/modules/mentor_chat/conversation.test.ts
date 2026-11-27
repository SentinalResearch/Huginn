/** Tests for conversation.ts. */
import { describe, expect, it } from "vitest";
import { ChatTurn, HISTORY_TURNS, buildMessages, formatDuration } from "./conversation";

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

describe("formatDuration", () => {
  it("uses ms under a second, seconds above", () => {
    expect(formatDuration(820)).toBe("820 ms");
    expect(formatDuration(3140)).toBe("3.1 s");
  });
});
