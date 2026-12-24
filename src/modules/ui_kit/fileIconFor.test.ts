/** Tests for fileIconFor.ts. */
import { describe, expect, it } from "vitest";
import { fileIconFor } from "./fileIconFor";

describe("fileIconFor", () => {
  it("goes by the ending, ignoring case", () => {
    expect(fileIconFor("habits.py")).toBe("filePython");
    expect(fileIconFor("DATA.JSON")).toBe("fileData");
    expect(fileIconFor("pyproject.toml")).toBe("fileOptions");
    expect(fileIconFor("test.env")).toBe("fileOptions");
  });

  it("knows some files by their whole name", () => {
    expect(fileIconFor("README.md")).toBe("fileReadme");
    expect(fileIconFor("PLAN.md")).toBe("fileText");
    expect(fileIconFor("requirements.txt")).toBe("fileOptions");
    expect(fileIconFor(".gitignore")).toBe("fileOptions");
  });

  it("falls back to the plain document", () => {
    expect(fileIconFor("Makefile")).toBe("fileDocument");
    expect(fileIconFor("py")).toBe("fileDocument");
    expect(fileIconFor("notes.xyz")).toBe("fileDocument");
  });
});
