/** Tests for useDebugger.ts: the command that appears in the Terminal. */
import { expect, it } from "vitest";
import { debugCommand } from "./useDebugger";

it("names the project's own files from the project, and quotes what needs it", () => {
  const ready = { python: "/p/habits/.venv/bin/python", debugpy: "/Users/sam/Library/Application Support/Huginn/debugpy/3.12/debugpy", port: 5678, firstLine: 1 };
  expect(debugCommand(ready, "/p/habits", "/p/habits/main.py")).toBe(
    "'.venv/bin/python' -X frozen_modules=off '/Users/sam/Library/Application Support/Huginn/debugpy/3.12/debugpy' --listen 127.0.0.1:5678 --wait-for-client 'main.py'",
  );
});
