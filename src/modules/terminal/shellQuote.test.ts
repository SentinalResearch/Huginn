/** Tests for shellQuote.ts. */
import { describe, expect, it } from "vitest";
import { runCommandFor, shellQuote } from "./shellQuote";

describe("shellQuote", () => {
  it("keeps paths with spaces as one word", () => {
    expect(shellQuote("/my project/main.py")).toBe("'/my project/main.py'");
  });

  it("escapes single quotes", () => {
    expect(shellQuote("it's.py")).toBe(`'it'\\''s.py'`);
  });
});

describe("runCommandFor", () => {
  it("runs Python files with python3, or the project's .venv when there is one", () => {
    expect(runCommandFor("/p/main.py", false)).toBe("python3 '/p/main.py'");
    expect(runCommandFor("/p/main.py", true)).toBe(".venv/bin/python '/p/main.py'");
  });

  it("does not know how to run other files", () => {
    expect(runCommandFor("/p/notes.md", false)).toBeNull();
  });
});
