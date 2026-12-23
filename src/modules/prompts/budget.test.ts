/** Tests for budget.ts: measuring text in tokens and cutting it to fit a model's context window. */
import { describe, expect, it } from "vitest";
import { cutToTokens, estimateTokens, questionRoom, windowAround } from "./budget";

describe("estimateTokens", () => {
  it("counts code full of numbers and brackets as more tokens than prose of the same length", () => {
    const code = "value_12 = compute(12)";
    const prose = "every day I check in  ".slice(0, code.length);
    expect(estimateTokens(code)).toBeGreaterThan(estimateTokens(prose));
    expect(estimateTokens("")).toBe(0);
  });
});

describe("cutToTokens", () => {
  it("leaves a short text alone and cuts a long one at a whole line, saying so", () => {
    expect(cutToTokens("a = 1\nb = 2", 50)).toBe("a = 1\nb = 2");
    const cut = cutToTokens("one two three\n".repeat(100), 60);
    expect(cut.endsWith("(the rest is not shown)")).toBe(true);
    expect(estimateTokens(cut)).toBeLessThanOrEqual(60);
  });

  it("gives nothing when not even one line fits", () => {
    expect(cutToTokens("one two three four five six seven eight nine ten", 5)).toBe("");
  });
});

describe("windowAround", () => {
  const lines = Array.from({ length: 200 }, (_, i) => `line ${i + 1}`);

  it("keeps the focus line in view, wherever it is, within the limit", () => {
    for (const focus of [1, 100, 200, 999]) {
      const text = windowAround(lines, focus, 120);
      expect(text.split("\n")).toContain(`line ${Math.min(focus, 200)}`);
      expect(estimateTokens(text)).toBeLessThanOrEqual(120);
    }
  });

  it("shows everything when it fits", () => {
    expect(windowAround(["a", "b"], 1, 100)).toBe("a\nb");
  });
});

describe("questionRoom", () => {
  it("keeps room for the answer, but never most of a small window", () => {
    expect(questionRoom(32_768, 1_500)).toBe(28_646);
    expect(questionRoom(4_096, 6_000)).toBe(2_744);
  });
});
