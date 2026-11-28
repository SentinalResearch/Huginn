/** Tests for markdown.ts. */
import { describe, expect, it } from "vitest";
import { parseBlocks, parseInline } from "./markdown";

describe("parseBlocks", () => {
  it("finds paragraphs, headings, lists and code", () => {
    const blocks = parseBlocks("## Goals\nFirst line\nsame paragraph\n\n- one\n- two\n1. first\n```python\nx = 1\n```");
    expect(blocks).toEqual([
      { type: "heading", text: "Goals" },
      { type: "paragraph", text: "First line same paragraph" },
      { type: "list", ordered: false, items: ["one", "two"] },
      { type: "list", ordered: true, items: ["first"] },
      { type: "code", language: "python", text: "x = 1" },
    ]);
  });

  it("shows a code block that is still streaming", () => {
    expect(parseBlocks("```python\ndef f():")).toEqual([{ type: "code", language: "python", text: "def f():" }]);
  });
});

describe("parseInline", () => {
  it("splits code and bold from plain text", () => {
    expect(parseInline("Use `dict.get` for **safe** lookups")).toEqual([
      { type: "text", text: "Use " },
      { type: "code", text: "dict.get" },
      { type: "text", text: " for " },
      { type: "bold", text: "safe" },
      { type: "text", text: " lookups" },
    ]);
  });

  it("finds ==highlights== but leaves == inside code alone", () => {
    expect(parseInline("Next is ==checking in== and `a == b`")).toEqual([
      { type: "text", text: "Next is " },
      { type: "mark", text: "checking in" },
      { type: "text", text: " and " },
      { type: "code", text: "a == b" },
    ]);
    expect(parseInline("if x == y and z == w")).toEqual([{ type: "text", text: "if x == y and z == w" }]);
  });
});
