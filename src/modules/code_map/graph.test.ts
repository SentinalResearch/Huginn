/** Tests for graph.ts. They also show how a map becomes columns and lines on the Map page. */
import { describe, expect, it } from "vitest";
import { callersOf, columnsOf, dataId, edgesOf, firstPick, orderFiles, relatedTo, testsOf } from "./graph";
import { fn, habitMap } from "./fixtures.test-helpers";

describe("columnsOf", () => {
  it("puts callers left of what they call, then the tests", () => {
    const titles = columnsOf(habitMap).map((column) => column.title);
    expect(titles).toEqual(["main.py", "habits.py", "storage.py", "tests/test_habits.py"]);
  });

  it("puts the data files under the last code column", () => {
    const columns = columnsOf(habitMap);
    expect(columns[2].data).toEqual(["habits.json"]);
    expect(columns[0].data).toEqual([]);
  });

  it("groups tests from several files in one column", () => {
    const map = { ...habitMap, functions: [...habitMap.functions, fn("tests/test_storage.py::test_save")] };
    const tests = columnsOf(map).at(-1)!;
    expect(tests.title).toBe("tests");
    expect(tests.groups.map((group) => group.title)).toEqual(["tests/test_habits.py", "tests/test_storage.py"]);
  });
});

describe("orderFiles", () => {
  it("keeps going when two files call each other", () => {
    const a = fn("a.py::one", { calls: ["b.py::two"] });
    const b = fn("b.py::two", { calls: ["a.py::one"] });
    expect(orderFiles([a, b]).sort()).toEqual(["a.py", "b.py"]);
  });
});

describe("edgesOf and relatedTo", () => {
  const edges = edgesOf(habitMap);

  it("draws calls, data and tests", () => {
    expect(edges).toContainEqual({ from: "main.py::cli", to: "habits.py::add_habit", kind: "call" });
    expect(edges).toContainEqual({ from: "storage.py::save", to: dataId("habits.json"), kind: "data" });
    expect(edges).toContainEqual({ from: "tests/test_habits.py::test_add_habit", to: "habits.py::add_habit", kind: "test" });
  });

  it("keeps a picked function's neighbours bright", () => {
    const related = relatedTo(edges, "habits.py::add_checkin");
    expect([...related].sort()).toEqual(
      ["habits.py::add_checkin", "habits.py::load_habits", "main.py::cli", "storage.py::save", "tests/test_habits.py::test_checkin_new_habit", "tests/test_habits.py::test_checkin_saves"].sort(),
    );
  });
});

describe("callers and tests", () => {
  it("lists who calls a function, leaving tests to their own list", () => {
    expect(callersOf(habitMap, "storage.py::save").map((f) => f.id)).toEqual(["habits.py::add_habit", "habits.py::add_checkin"]);
    expect(testsOf(habitMap, "storage.py::save").map((f) => f.name)).toEqual(["test_checkin_saves"]);
  });

  it("first shows a function whose test fails", () => {
    expect(firstPick(habitMap, new Set(["tests/test_habits.py::test_checkin_new_habit"]))).toBe("habits.py::add_checkin");
    expect(firstPick(habitMap, new Set())).toBe("main.py::cli");
  });
});
