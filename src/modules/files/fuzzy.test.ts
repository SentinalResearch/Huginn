/**
 * Tests for fuzzy.ts: how quick open matches and orders files and commands.
 */
import { describe, expect, it } from "vitest";
import { fuzzyScore, rankByQuery } from "./fuzzy";

describe("fuzzyScore", () => {
  it("matches letters in order, ignoring case and spaces", () => {
    expect(fuzzyScore("tha", "tests/test_habits.py")).not.toBeNull();
    expect(fuzzyScore("Run T", "Run tests")).not.toBeNull();
  });

  it("does not match letters out of order or missing", () => {
    expect(fuzzyScore("ba", "abc")).toBeNull();
    expect(fuzzyScore("xyz", "habits.py")).toBeNull();
  });

  it("matches everything with an empty query", () => {
    expect(fuzzyScore("", "anything")).toBe(0);
  });

  it("scores letters in a row above scattered ones", () => {
    expect(fuzzyScore("hab", "habits.py")!).toBeGreaterThan(fuzzyScore("hab", "h_a_b.py")!);
  });

  it("scores the file name above the folder", () => {
    expect(fuzzyScore("st", "storage.py")!).toBeGreaterThan(fuzzyScore("st", "src/tool.py")!);
  });
});

describe("rankByQuery", () => {
  const files = ["main.py", "habits.py", "storage.py", "tests/test_habits.py"];

  it("keeps only matches, best first", () => {
    expect(rankByQuery(files, "habits", (f) => f, 10)).toEqual(["habits.py", "tests/test_habits.py"]);
  });

  it("keeps the original order for an empty query, up to the limit", () => {
    expect(rankByQuery(files, "", (f) => f, 2)).toEqual(["main.py", "habits.py"]);
  });
});
