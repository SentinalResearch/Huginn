/** Tests for fileIconFor.ts. */
import { describe, expect, it } from "vitest";
import { fileIconFor } from "./fileIconFor";

describe("fileIconFor", () => {
  it("goes by the ending, ignoring case", () => {
    expect(fileIconFor("habits.py")).toBe("python");
    expect(fileIconFor("DATA.JSON")).toBe("json");
    expect(fileIconFor("test.env")).toBe("tune");
  });

  it("knows some files by their whole name", () => {
    expect(fileIconFor("README.md")).toBe("readme");
    expect(fileIconFor("PLAN.md")).toBe("markdown");
    expect(fileIconFor("requirements.txt")).toBe("python");
    expect(fileIconFor(".gitignore")).toBe("git");
  });

  it("falls back to the plain document", () => {
    expect(fileIconFor("Makefile")).toBe("document");
    expect(fileIconFor("py")).toBe("document");
    expect(fileIconFor("notes.xyz")).toBe("document");
  });
});
