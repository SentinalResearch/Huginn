/** Tests for paths.ts. They also show how each helper behaves. */
import { describe, expect, it } from "vitest";
import { baseName, fileBadge, isInside } from "./paths";

describe("baseName", () => {
  it("returns the last part of a path", () => {
    expect(baseName("/Users/me/project/main.py")).toBe("main.py");
  });

  it("ignores a trailing slash on folders", () => {
    expect(baseName("/Users/me/project/")).toBe("project");
  });
});

describe("isInside", () => {
  it("matches files inside the folder", () => {
    expect(isInside("/a/src/app.py", "/a/src")).toBe(true);
  });

  it("does not match a folder that only shares the start of the name", () => {
    expect(isInside("/a/src-old/app.py", "/a/src")).toBe(false);
  });
});

describe("fileBadge", () => {
  it("labels files by extension, for the tree icons", () => {
    expect(fileBadge("habits.py")).toEqual({ label: "py", kind: "python" });
    expect(fileBadge("PLAN.md")).toEqual({ label: "md", kind: "doc" });
    expect(fileBadge("Makefile")).toEqual({ label: "·", kind: "other" });
  });
});
