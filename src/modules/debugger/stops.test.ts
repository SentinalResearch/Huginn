/** Tests for stops.ts: where dots go, and which changes a running program hears about. */
import { expect, it } from "vitest";
import { changedStops, cleanStops, codeLineFrom, toggleStop, withLines } from "./stops";

const CODE = "import json\n\n# Count the days\ncount = 0\n\n";

it("puts a dot on a click and takes it away on the next", () => {
  const once = toggleStop({}, "/p/a.py", CODE, 4);
  expect(once).toEqual({ "/p/a.py": [4] });
  expect(toggleStop(once, "/p/a.py", CODE, 4)).toEqual({});
});

it("moves a dot from an empty line or a comment to the code below", () => {
  expect(codeLineFrom(CODE, 2)).toBe(4);
  expect(codeLineFrom(CODE, 5)).toBeNull();
  expect(toggleStop({}, "/p/a.py", CODE, 5)).toEqual({});
});

it("tells a running program only about the files that changed", () => {
  expect(changedStops({ a: [1], b: [2] }, { a: [1], b: [2, 3], c: [4] })).toEqual({ b: [2, 3], c: [4] });
  expect(changedStops({ a: [1] }, {})).toEqual({ a: [] });
});

it("keeps lines sorted and once each, and drops broken saves", () => {
  expect(withLines({}, "a", [7, 2, 7])).toEqual({ a: [2, 7] });
  expect(cleanStops({ a: [3, "x", -1], b: "no", c: [] })).toEqual({ a: [3] });
  expect(cleanStops(null)).toEqual({});
});
