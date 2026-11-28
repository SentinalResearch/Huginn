/** Tests for highlight.ts: colouring a line of Python for the function view. */
import { describe, expect, it } from "vitest";
import { highlightPython } from "./highlight";

describe("highlightPython", () => {
  it("colours keywords, strings, numbers and comments", () => {
    const tokens = highlightPython('    if cmd == "add": n = 2  # note');
    expect(tokens.filter((t) => t.kind).map((t) => [t.kind, t.text])).toEqual([
      ["k", "if"],
      ["s", '"add"'],
      ["n", "2"],
      ["c", "# note"],
    ]);
  });

  it("gives back the exact line", () => {
    const line = "def save(data, path=f'{x}.json'):  # it's fine";
    expect(highlightPython(line).map((t) => t.text).join("")).toBe(line);
  });
});
