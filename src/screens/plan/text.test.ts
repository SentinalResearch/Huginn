/** Tests for text.ts: what the Plan screen writes on screen. */
import { describe, expect, it } from "vitest";
import { emptyPlan } from "../../modules/project_space";
import { markSegments, metaLine, noteText, paragraphs, pythonVersionFrom, starSegments, tildePath, visibleAnswer } from "./text";

describe("plan screen text", () => {
  it("shortens the home folder", () => {
    expect(tildePath("/Users/sam/Projects/habits")).toBe("~/Projects/habits");
    expect(tildePath("/Volumes/work/habits")).toBe("/Volumes/work/habits");
  });

  it("marks **starred** words and drops stray Markdown", () => {
    expect(starSegments("It touches **files** and *dates*.")).toEqual([
      { text: "It touches ", marked: false },
      { text: "files", marked: true },
      { text: " and dates.", marked: false },
    ]);
    expect(paragraphs("One.\n\n  Two.\n")).toEqual(["One.", "Two."]);
  });

  it("marks learn words where they appear", () => {
    expect(markSegments("Dates and dictionaries", ["dictionaries", "nope"])).toEqual([
      { text: "Dates and ", marked: false },
      { text: "dictionaries", marked: true },
    ]);
  });

  it("writes the meta line and note, leaving out what is unknown", () => {
    const plan = { ...emptyPlan("x", new Date(0)), milestones: [], sessions: 6, layoutFiles: ["a.py"] };
    expect(metaLine(plan, "3.12")).toBe("0 milestones · about 6 sessions · Python 3.12");
    expect(metaLine({ ...plan, sessions: undefined }, null)).toBe("0 milestones");
    expect(noteText(plan, true)).toBe("Plan updated · 0 milestones, 1 file");
  });

  it("reads the Python version", () => {
    expect(pythonVersionFrom('{"python": "/opt/homebrew/bin/python3.12"}')).toBe("3.12");
    expect(pythonVersionFrom('{"python": "/x/.venv/bin/python", "pythonVersion": "Python 3.11.4"}')).toBe("3.11");
    expect(pythonVersionFrom('{"python": "/x/.venv/bin/python"}')).toBeNull();
    expect(pythonVersionFrom("oops")).toBeNull();
  });

  it("hides inline thinking", () => {
    expect(visibleAnswer("<think>hm</think>Hello")).toBe("Hello");
    expect(visibleAnswer("<think>still going")).toBe("");
  });
});
