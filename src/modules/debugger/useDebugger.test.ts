/** Tests for useDebugger.ts: the command that appears in the Terminal. */
import { expect, it } from "vitest";
import { debugCommand } from "./useDebugger";

it("names the project's own files from the project, and quotes what needs it", () => {
  const ready = { python: "/p/habits/.venv/bin/python", starter: "/Users/sam/Library/Application Support/Huginn/debugpy/start.py", port: 5678, firstLine: 1 };
  expect(debugCommand(ready, "/p/habits", "/p/habits/main.py")).toBe("'.venv/bin/python' '/Users/sam/Library/Application Support/Huginn/debugpy/start.py' 5678 'main.py'");
});
