/**
 * Tests for lineChanges.ts: the gutter marks for lines changed since the last commit.
 */
import { describe, expect, it } from "vitest";
import { lineChanges } from "./lineChanges";

describe("lineChanges", () => {
  it("marks nothing when the text is unchanged", () => {
    expect(lineChanges("a\nb", "a\nb")).toEqual({ added: [], modified: [] });
  });

  it("marks every line of a new file as added", () => {
    expect(lineChanges("", "a\nb")).toEqual({ added: [1, 2], modified: [] });
  });

  it("marks inserted lines as added", () => {
    expect(lineChanges("a\nd", "a\nb\nc\nd")).toEqual({ added: [2, 3], modified: [] });
  });

  it("marks a changed line as modified", () => {
    expect(lineChanges("a\nb\nc", "a\nB\nc")).toEqual({ added: [], modified: [2] });
  });

  it("keeps separate edits apart", () => {
    expect(lineChanges("a\nb\nc\nd", "a\nB\nc\nd\ne")).toEqual({ added: [5], modified: [2] });
  });

  it("marks nothing for a pure deletion", () => {
    expect(lineChanges("a\nb\nc", "a\nc")).toEqual({ added: [], modified: [] });
  });
});
