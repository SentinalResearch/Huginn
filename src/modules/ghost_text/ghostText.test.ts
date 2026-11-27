/** Tests for ghostText.ts. Read them as the rules for what ghost text shows. */
import { describe, expect, it } from "vitest";
import { MAX_PREFIX_CHARS, cleanHint, firstLineOf, hintMessages, shouldSuggest, splitAround } from "./ghostText";

describe("splitAround", () => {
  it("splits at the cursor", () => {
    expect(splitAround("abcdef", 2)).toEqual({ prefix: "ab", suffix: "cdef" });
  });

  it("keeps the code closest to the cursor when the file is long", () => {
    const text = "x".repeat(MAX_PREFIX_CHARS + 10) + "END";
    expect(splitAround(text, text.length).prefix.endsWith("END")).toBe(true);
    expect(splitAround(text, text.length).prefix.length).toBe(MAX_PREFIX_CHARS);
  });
});

describe("shouldSuggest", () => {
  it("suggests at the end of a line", () => {
    expect(shouldSuggest("   ")).toBe(true);
  });

  it("stays quiet in the middle of a line", () => {
    expect(shouldSuggest("name)")).toBe(false);
  });
});

describe("firstLineOf", () => {
  it("keeps one line of a longer completion", () => {
    expect(firstLineOf("return a + b\nprint('x')")).toBe("return a + b");
  });

  it("keeps the line break when the completion starts on the next line", () => {
    expect(firstLineOf("\n\n    return a + b\n")).toBe("\n    return a + b");
  });

  it("shows nothing for an empty completion", () => {
    expect(firstLineOf("\n  \n")).toBe("");
  });
});

describe("hints", () => {
  it("marks the cursor in the code sent to the model", () => {
    const messages = hintMessages("def f():\n    ", "\n");
    expect(messages[1].content).toBe("def f():\n    <CURSOR>\n");
  });

  it("keeps the first comment line and drops code fences", () => {
    expect(cleanHint("```python\n# add today to the list\nx = 1\n```")).toBe("# add today to the list");
  });

  it("turns a plain sentence into a comment", () => {
    expect(cleanHint("Return the sum of a and b")).toBe("# Return the sum of a and b");
  });
});
