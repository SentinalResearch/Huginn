/** Tests for findText.ts: how Find in files matches and replaces, one example per rule. */
import { describe, expect, it } from "vitest";
import { DEFAULT_FIND_OPTIONS, FindOptions, buildPattern, findMatches, replaceMatches } from "./findText";

/** Helper: compiles a search that must be valid. */
function pattern(query: string, options: Partial<FindOptions> = {}): RegExp {
  const built = buildPattern(query, { ...DEFAULT_FIND_OPTIONS, ...options });
  if (!built.ok) throw new Error(built.reason);
  return built.pattern;
}

const CODE = "def add_habit(name):\n    habits[name] = []\n\ndef add(a, b):\n    return a + b\n";

describe("findMatches", () => {
  it("lists every match with its line and column, ignoring case by default", () => {
    const found = findMatches(CODE, pattern("ADD"));
    expect(found.map((m) => [m.line, m.column])).toEqual([[1, 5], [4, 5]]);
    expect(found[0].lineText).toBe("def add_habit(name):");
  });

  it("a plain search treats regex characters as text", () => {
    expect(findMatches("a.b axb", pattern("a.b"))).toHaveLength(1);
  });

  it("whole word and case options narrow the matches", () => {
    expect(findMatches(CODE, pattern("add", { wholeWord: true })).map((m) => m.line)).toEqual([4]);
    expect(findMatches("Habit habit", pattern("habit", { caseSensitive: true })).map((m) => m.column)).toEqual([7]);
  });

  it("regex mode uses the text as a regular expression", () => {
    expect(findMatches(CODE, pattern("^def \\w+", { regex: true })).map((m) => m.length)).toEqual([13, 7]);
  });

  it("stops at the limit", () => {
    expect(findMatches("a a a a", pattern("a"), 2)).toHaveLength(2);
  });
});

describe("buildPattern", () => {
  it("explains empty text and broken regexes", () => {
    expect(buildPattern("", DEFAULT_FIND_OPTIONS).ok).toBe(false);
    const broken = buildPattern("(", { ...DEFAULT_FIND_OPTIONS, regex: true });
    expect(broken.ok === false && broken.reason).toMatch(/Not a valid regex/);
  });
});

describe("replaceMatches", () => {
  it("replaces exactly the listed matches and counts them", () => {
    const result = replaceMatches(CODE, pattern("add", { wholeWord: true }), "plus", DEFAULT_FIND_OPTIONS);
    expect(result.count).toBe(1);
    expect(result.text).toContain("def plus(a, b):");
    expect(result.text).toContain("def add_habit(name):");
  });

  it("keeps a dollar sign literal in a plain search, and fills groups in regex mode", () => {
    expect(replaceMatches("x", pattern("x"), "$1", DEFAULT_FIND_OPTIONS).text).toBe("$1");
    const options = { ...DEFAULT_FIND_OPTIONS, regex: true };
    expect(replaceMatches("def add(a):", pattern("def (\\w+)", options), "def new_$1", options).text).toBe("def new_add(a):");
  });
});
