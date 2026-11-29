/** Tests for minimalEdit.ts: the smallest splice between two texts. */
import { describe, expect, it } from "vitest";
import { minimalEdit } from "./minimalEdit";

/** Helper: applies a splice, to check it really produces the new text. */
function apply(before: string, after: string): string {
  const splice = minimalEdit(before, after);
  return before.slice(0, splice.start) + splice.text + before.slice(splice.end);
}

describe("minimalEdit", () => {
  it("replaces only the part that changed", () => {
    expect(minimalEdit("x  =  1\nprint(x)\n", "x = 1\nprint(x)\n")).toEqual({ start: 2, end: 5, text: "=" });
  });

  it("handles repeats, insertions, deletions and no change", () => {
    for (const [before, after] of [["aa", "aaa"], ["aaa", "aa"], ["", "abc"], ["abc", ""], ["same", "same"]]) {
      expect(apply(before, after)).toBe(after);
    }
    expect(minimalEdit("same", "same")).toEqual({ start: 4, end: 4, text: "" });
  });
});
