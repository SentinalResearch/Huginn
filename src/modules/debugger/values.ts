/**
 * `debugger` module: turns debugpy's variables into what the Values panel shows: leaves out what
 * a learner didn't write, and marks what the last step changed. Pure; tested in values.test.ts.
 */
import type { StackFrame, Variable } from "./protocol";

/** One value in the panel. */
export interface Value {
  name: string;
  /** As Python writes it: "[1, 2]". */
  text: string;
  /** "list", "int", ...; "" when unknown. */
  type: string;
  /** Not 0 when it can be opened. Only valid until the next step. */
  inside: number;
  /** True when the last step made it or changed it. */
  changed: boolean;
}

/** Values that belong together: a function's own, or the whole program's. */
export interface ValueGroup {
  /** "streak()" or "Program". */
  title: string;
  values: Value[];
}

/** The name debugpy gives code outside any function. */
export const MODULE_FRAME = "<module>";

/** debugpy's own bundles ("special variables", "function variables"), which only add noise. */
const BUNDLE = / variables$/;

/** The variables worth showing: the person's, without debugpy's bundles, imported modules and "len()". */
export function worthShowing(variables: Variable[]): Variable[] {
  return variables.filter((variable) => !BUNDLE.test(variable.name) && variable.type !== "module" && !variable.name.endsWith("()"));
}

/** What each group held when last seen: group key → variable name → text. */
export type Memory = Map<string, Map<string, string>>;

/**
 * A function's place in the call stack, so its values are compared with its own earlier ones and
 * not with another function's. `depth` counts from the bottom: calls above it come and go.
 */
export function groupKey(frame: StackFrame, depth: number): string {
  return frame.name === MODULE_FRAME ? "program" : `${depth} ${frame.name}`;
}

/**
 * The values to show for one group, with what changed since `memory` marked.
 * A group seen for the first time has no marks: on entering a function everything is new, and
 * marking it all would say nothing.
 */
export function toValues(variables: Variable[], before: Map<string, string> | undefined): Value[] {
  return worthShowing(variables).map(({ name, value, type, variablesReference }) => ({
    name,
    text: value,
    type: type ?? "",
    inside: variablesReference,
    changed: before !== undefined && before.get(name) !== value,
  }));
}

/**
 * The memory for the next step: `shown` replaces those groups' old values, and functions that
 * are no longer running are forgotten, so calling one again starts clean.
 */
export function remember(memory: Memory, shown: Map<string, Value[]>, running: Set<string>): Memory {
  const next: Memory = new Map([...memory].filter(([key]) => running.has(key)));
  shown.forEach((values, key) => next.set(key, new Map(values.map((value) => [value.name, value.text]))));
  return next;
}
