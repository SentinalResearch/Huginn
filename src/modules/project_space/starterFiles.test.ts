/** Tests for starterFiles.ts: the text new files start with. */
import { describe, expect, it } from "vitest";
import { emptyPlan } from "./plan";
import { fileBrief, fileHeader, languageOf, plannedFiles, stripCodeFence } from "./starterFiles";

const plan = {
  ...emptyPlan("habits", new Date(0)),
  title: "Habits",
  milestones: [
    {
      id: "M-1",
      name: "Add and list habits",
      learn: "lists",
      files: ["main.py"],
      tasks: [{ id: "T-1", title: "Add a habit", what: "", doneWhen: [], steps: [], learn: [], files: ["habits.py"], status: "doing" as const }],
    },
  ],
  layoutFiles: ["main.py", "habits.py", "tests/", "data.json"],
};

describe("starter files", () => {
  it("finds what a file is for", () => {
    expect(fileBrief(plan, "habits.py")).toEqual({ purpose: "Add and list habits (milestone 1).", tasks: ["Add a habit"] });
    expect(fileBrief(plan, "other.py").purpose).toBe("Part of Habits.");
  });

  it("writes a header in the file's comment style", () => {
    const brief = { purpose: "Add habits.", tasks: ["Add a habit"] };
    expect(fileHeader("habits.py", brief)).toBe("# habits.py\n# Purpose: Add habits.\n# TODO: Add a habit\n");
    expect(fileHeader("style.css", brief)).toContain("/*\n  style.css");
    expect(fileHeader("README.md", brief)).toBe("# README.md\n\nAdd habits.\n\nTODO: Add a habit\n");
    expect(fileHeader("data.json", brief)).toBeNull();
    expect(languageOf("main.py")).toBe("Python");
  });

  it("cleans a fenced model reply", () => {
    expect(stripCodeFence("```python\nimport json\n```")).toBe("import json\n");
    expect(stripCodeFence("<think>hm</think>\n\n")).toBe("");
  });

  it("lists files, not folders", () => {
    expect(plannedFiles(plan)).toEqual(["main.py", "habits.py", "data.json"]);
  });
});
