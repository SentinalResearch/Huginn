/** Tests for session.ts: the settings basedpyright gets when it asks for them. */
import { describe, expect, it } from "vitest";
import { settingsFor } from "./session";

describe("settingsFor", () => {
  it("points basedpyright at the project's Python, so .venv imports resolve", () => {
    expect(settingsFor("python", "/p/.venv/bin/python")).toEqual({ pythonPath: "/p/.venv/bin/python" });
  });

  it("asks for standard type checking of open files", () => {
    expect(settingsFor("basedpyright.analysis", "python3")).toMatchObject({ typeCheckingMode: "standard", diagnosticMode: "openFilesOnly" });
    expect(settingsFor("basedpyright", "python3")).toMatchObject({ analysis: { typeCheckingMode: "standard" } });
  });

  it("has no settings for other sections", () => {
    expect(settingsFor("editor", "python3")).toBeNull();
    expect(settingsFor(undefined, "python3")).toBeNull();
  });
});
