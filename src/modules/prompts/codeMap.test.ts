/** Tests for codeMap.ts: the line-notes prompt for the Map page. */
import { describe, expect, it } from "vitest";
import { lineNotesPrompt } from "./codeMap";

describe("lineNotesPrompt", () => {
  it("numbers the function with its real file lines and lists failures", () => {
    const [system, user] = lineNotesPrompt({ file: "habits.py", source: "def a():\n    return 1", firstLine: 17, failures: ["line 18: KeyError (test_a)"] });
    expect(system.content).toContain("JSON only");
    expect(user.content).toContain("17| def a():");
    expect(user.content).toContain("18|     return 1");
    expect(user.content).toContain("line 18: KeyError (test_a)");
  });
});
