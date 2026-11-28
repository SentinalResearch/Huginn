/**
 * Tests for runCommand.ts: what Run types into the terminal.
 */
import { describe, expect, it } from "vitest";
import { runFileCommand } from "./runCommand";

/** Same rule as the terminal module's shellQuote, repeated so this test needs no other module. */
const quote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;

describe("runFileCommand", () => {
  it("runs a project file by its relative path with the project's Python", () => {
    expect(runFileCommand("/p/habits.py", "/p", "/p/.venv/bin/python", quote)).toBe("'/p/.venv/bin/python' 'habits.py'");
  });

  it("leaves a bare python3 for the shell to find", () => {
    expect(runFileCommand("/p/tests/a b.py", "/p", "python3", quote)).toBe("python3 'tests/a b.py'");
  });

  it("does not run files that are not Python", () => {
    expect(runFileCommand("/p/README.md", "/p", "python3", quote)).toBeNull();
  });
});
