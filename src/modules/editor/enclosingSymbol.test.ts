/**
 * Tests for enclosingSymbol.ts: which function the header names for a cursor line.
 */
import { describe, expect, it } from "vitest";
import { enclosingSymbol } from "./enclosingSymbol";

const FILE = [
  "import json", // 1
  "", // 2
  "def load_habits():", // 3
  "    with open('h.json') as f:", // 4
  "        return json.load(f)", // 5
  "", // 6
  "", // 7
  "class Store:", // 8
  "    def save(self):", // 9
  "        # write it", // 10
  "        pass", // 11
  "", // 12
  "    limit = 3", // 13
  "", // 14
  "VERSION = 1", // 15
].join("\n");

describe("enclosingSymbol", () => {
  it("is null at the top level", () => {
    expect(enclosingSymbol(FILE, 1)).toBeNull();
    expect(enclosingSymbol(FILE, 15)).toBeNull();
  });

  it("names the function on its own def line", () => {
    expect(enclosingSymbol(FILE, 3)).toBe("load_habits");
  });

  it("finds the function around a nested block", () => {
    expect(enclosingSymbol(FILE, 5)).toBe("load_habits");
  });

  it("prefers the innermost definition", () => {
    expect(enclosingSymbol(FILE, 11)).toBe("save");
    expect(enclosingSymbol(FILE, 10)).toBe("save");
  });

  it("goes back out to the class after a method ends", () => {
    expect(enclosingSymbol(FILE, 13)).toBe("Store");
  });

  it("treats a blank line as part of what is above it", () => {
    expect(enclosingSymbol(FILE, 6)).toBe("load_habits");
  });

  it("handles async defs and out-of-range lines", () => {
    expect(enclosingSymbol("async def main():\n    pass", 2)).toBe("main");
    expect(enclosingSymbol("x = 1", 99)).toBeNull();
    expect(enclosingSymbol("", 1)).toBeNull();
  });
});
