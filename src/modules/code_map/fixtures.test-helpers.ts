/**
 * Test helpers for the code_map module: the design's habit tracker as a map, and a fake
 * localStorage. Shared by the module's tests; not part of the app.
 */
import type { TestRun } from "../checks";
import type { CodeMap, MapFunction } from "./types";

/** A function with sensible defaults; pass only what a test cares about. */
export function fn(id: string, extra: Partial<MapFunction> = {}): MapFunction {
  const [file, qualname] = id.split("::");
  return {
    id,
    file,
    name: qualname.split(".").pop()!,
    qualname,
    className: null,
    signature: `${qualname}()`,
    line: 1,
    endLine: 3,
    doc: "",
    isTest: file.includes("test_"),
    calls: [],
    data: [],
    concepts: [],
    source: `def ${qualname}():\n    pass\n    return`,
    ...extra,
  };
}

/** main.py calls habits.py, which calls storage.py; tests check habits.py and storage.py. */
export const habitMap: CodeMap = {
  files: [
    { path: "habits.py", isTest: false, error: null },
    { path: "main.py", isTest: false, error: null },
    { path: "storage.py", isTest: false, error: null },
    { path: "tests/test_habits.py", isTest: true, error: null },
  ],
  functions: [
    fn("habits.py::add_habit", { calls: ["habits.py::load_habits", "storage.py::save"] }),
    fn("habits.py::add_checkin", {
      line: 17,
      endLine: 21,
      calls: ["habits.py::load_habits", "storage.py::save"],
      source: "def add_checkin(name):\n    habits = load_habits()\n    today = date.today().isoformat()\n    habits[name].append(today)\n    save(habits)",
    }),
    fn("habits.py::load_habits", { data: [{ file: "habits.json", mode: "reads" }] }),
    fn("main.py::cli", { calls: ["habits.py::add_habit", "habits.py::add_checkin"] }),
    fn("storage.py::save", { data: [{ file: "habits.json", mode: "writes" }] }),
    fn("tests/test_habits.py::test_add_habit", { calls: ["habits.py::add_habit"] }),
    fn("tests/test_habits.py::test_checkin_saves", { calls: ["habits.py::add_checkin", "storage.py::save"] }),
    fn("tests/test_habits.py::test_checkin_new_habit", { calls: ["habits.py::add_checkin"] }),
  ],
  dataFiles: ["habits.json"],
  skipped: 0,
};

/** One pytest run: the new-habit check-in fails on line 20 of habits.py. */
export const habitRun: TestRun = {
  tests: [
    { name: "test_add_habit", file: "tests/test_habits.py", passed: true, seconds: 0, message: "" },
    { name: "test_checkin_saves", file: "tests/test_habits.py", passed: true, seconds: 0, message: "" },
    { name: "test_checkin_new_habit", file: "tests/test_habits.py", passed: false, seconds: 0, message: "KeyError: 'run' · habits.py:20" },
  ],
  passed: 2,
  failed: 1,
  ranAt: 0,
};

/** An in-memory Storage, like localStorage. */
export function fakeStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}
