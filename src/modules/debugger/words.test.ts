/** Tests for words.ts: the sentences a learner reads at each pause. */
import { describe, expect, it } from "vitest";
import type { Value } from "./values";
import { Move, questionAbout, whatErrorMeans, whatHappened } from "./words";

const value = (name: string, text: string, before?: string | null): Value => ({ name, text, type: "", inside: 0, changed: before !== undefined, before: before ?? null });
const move = (changes: Partial<Move>): Move => ({ ranOn: null, depth: 0, depthBefore: 0, functionName: "", functionBefore: "", returned: null, values: [], ...changes });

describe("whatHappened", () => {
  it("says what changed", () => {
    expect(whatHappened(move({ values: [value("count", "1", "0"), value("day", "1", null), value("days", "[1]")] }))).toBe("`count` went from `0` to `1`. `day` is now `1`.");
    expect(whatHappened(move({ values: [value("days", "[1]")] }))).toBe("No value changed.");
    expect(whatHappened(move({ values: ["a", "b", "c"].map((name) => value(name, "1", null)) }))).toContain("1 more changed.");
  });

  it("says when the program ran on by itself", () => {
    expect(whatHappened(move({ ranOn: "dot", depth: 1, functionName: "streak()", values: [value("count", "2", "0")] }))).toBe("Ran on to your dot. `count` is now `2`.");
    expect(whatHappened(move({ ranOn: "dot", depthBefore: 1, functionBefore: "streak()", returned: { name: "streak", text: "2" } }))).toBe("Ran on to your dot.");
  });

  it("follows the program into a function and back", () => {
    expect(whatHappened(move({ depth: 1, functionName: "streak()", values: [value("days", "[1, 2]")] }))).toBe("Went into `streak()`, with `days` = `[1, 2]`.");
    expect(whatHappened(move({ depthBefore: 1, functionBefore: "streak()", returned: { name: "streak", text: "2" }, values: [value("total", "2", null)] }))).toBe("`streak()` gave back `2`. `total` is now `2`.");
    expect(whatHappened(move({ depthBefore: 1, functionBefore: "save()", returned: { name: "save", text: "None" } }))).toBe("`save()` finished.");
  });
});

it("explains common errors, and has something true to say about any other", () => {
  expect(whatErrorMeans("KeyError: 'read'")).toContain("no key `'read'`");
  expect(whatErrorMeans("ZeroDivisionError: division by zero")).toContain("divides by zero");
  expect(whatErrorMeans("MyOwnError")).toContain("could not finish this line");
});

it("writes the Mentor's question with the real line and values", () => {
  const pause = { path: "/p/habits.py", line: 10, functionName: "streak()", groups: [{ title: "streak()", values: [value("name", "'read'")] }], error: "KeyError: 'read'", just: "", midLine: false, ran: null };
  expect(questionAbout(pause, "return len(habits[name])")).toBe("My program failed with KeyError: 'read' on line 10 of habits.py, in streak(): `return len(habits[name])`. Right now: name = `'read'`. Why did it fail here?");
  expect(questionAbout({ ...pause, error: null }, "")).toContain("about to run line 10");
});
