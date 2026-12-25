/** Tests for values.ts: what the Values panel leaves out and marks. */
import { expect, it } from "vitest";
import type { Variable } from "./protocol";
import { groupKey, remember, returnedIn, toValues, worthShowing } from "./values";

const variable = (name: string, value: string, type = "int"): Variable => ({ name, value, type, variablesReference: 0 });

it("shows the person's variables, not the debugger's bundles or imported modules", () => {
  const all = [variable("special variables", "", ""), variable("function variables", "", ""), variable("json", "<module 'json'>", "module"), variable("len()", "3"), variable("(return) streak", "2"), variable("habits", "{}", "dict")];
  expect(worthShowing(all).map((v) => v.name)).toEqual(["habits"]);
  expect(returnedIn(all)).toEqual({ name: "streak", text: "2" });
});

it("marks what a step changed or made, but nothing on entering a function", () => {
  const before = new Map([["count", "0"], ["days", "[1]"]]);
  const after = [variable("count", "1"), variable("day", "1"), variable("days", "[1]")];
  expect(toValues(after, before).filter((v) => v.changed).map((v) => v.name)).toEqual(["count", "day"]);
  expect(toValues(after, undefined).some((v) => v.changed)).toBe(false);
});

it("forgets a function once it has returned, and keeps the ones still running", () => {
  const frame = (name: string) => ({ id: 1, name, line: 1 });
  const [program, streak] = [groupKey(frame("<module>"), 0), groupKey(frame("streak"), 1)];
  let memory = remember(new Map(), new Map([[program, toValues([variable("a", "1")], undefined)], [streak, toValues([variable("count", "0")], undefined)]]), new Set([program, streak]));
  expect([...memory.keys()]).toEqual([program, streak]);
  memory = remember(memory, new Map(), new Set([program]));
  expect(memory.get(program)?.get("a")).toBe("1");
  expect(memory.has(streak)).toBe(false);
});
