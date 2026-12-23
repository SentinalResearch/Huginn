/**
 * Tests for schemas.ts: each JSON-mode shape accepts the example its prompt shows, so the
 * prompt, the schema and the reader agree. A tiny checker (types and required fields only) is
 * enough here: the real enforcement is the model server's grammar.
 */
import { describe, expect, it } from "vitest";
import { HINT_STEPS } from "./prompts";
import { ANOTHER_WAY_SCHEMA, HINT_LADDER_SCHEMA, LINE_NOTES_SCHEMA, NEW_TASK_SCHEMA, PLAN_CHANGE_SCHEMA, PLAN_SCHEMA, WRAP_UP_SCHEMA } from "./schemas";
import { planChangeSystemPrompt, planJsonSystemPrompt } from "./planning";

/** True when `value` fits `schema` (type, required, items, enum, array size). */
function fits(value: unknown, schema: Record<string, unknown>): boolean {
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return false;
  switch (schema.type) {
    case "string": return typeof value === "string";
    case "integer": return Number.isInteger(value);
    case "boolean": return typeof value === "boolean";
    case "array": {
      if (!Array.isArray(value)) return false;
      if (typeof schema.minItems === "number" && value.length < schema.minItems) return false;
      if (typeof schema.maxItems === "number" && value.length > schema.maxItems) return false;
      return value.every((item) => fits(item, schema.items as Record<string, unknown>));
    }
    case "object": {
      if (!value || typeof value !== "object") return false;
      const record = value as Record<string, unknown>;
      const properties = schema.properties as Record<string, Record<string, unknown>>;
      if (!(schema.required as string[]).every((key) => key in record)) return false;
      return Object.entries(record).every(([key, field]) => !(key in properties) || fits(field, properties[key]));
    }
    default: return true;
  }
}

describe("JSON-mode schemas", () => {
  it("the plan schema accepts the plan prompt's own example", () => {
    const prompt = planJsonSystemPrompt();
    const example = JSON.parse(prompt.slice(prompt.indexOf("{")));
    expect(fits(example, PLAN_SCHEMA.schema)).toBe(true);
  });

  it("the plan change schema accepts each of the change prompt's examples, which name only what changes", () => {
    const examples = planChangeSystemPrompt().split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line));
    for (const example of examples) {
      expect(fits(example, PLAN_CHANGE_SCHEMA.schema)).toBe(true);
      const known = PLAN_CHANGE_SCHEMA.schema.properties as Record<string, unknown>;
      expect(Object.keys(example).every((key) => key in known)).toBe(true);
    }
  });

  it("the hint ladder needs exactly HINT_STEPS hints", () => {
    const hints = Array.from({ length: HINT_STEPS }, (_, i) => `hint ${i + 1}`);
    expect(fits({ hints }, HINT_LADDER_SCHEMA.schema)).toBe(true);
    expect(fits({ hints: hints.slice(1) }, HINT_LADDER_SCHEMA.schema)).toBe(false);
  });

  it("'Another way' allows both a plain no and a full idea", () => {
    expect(fits({ found: false }, ANOTHER_WAY_SCHEMA.schema)).toBe(true);
    expect(fits({ found: true, fromLine: 8, toLine: 9, newCode: "x", why: "y" }, ANOTHER_WAY_SCHEMA.schema)).toBe(true);
    expect(fits({ fromLine: 8 }, ANOTHER_WAY_SCHEMA.schema)).toBe(false);
  });

  it("line notes, new tasks and the wrap-up accept their prompts' shapes", () => {
    expect(fits({ summary: "Saves a date.", notes: [{ line: 18, note: "Gets every habit." }] }, LINE_NOTES_SCHEMA.schema)).toBe(true);
    expect(fits({ title: "Save habits", what: "w", doneWhen: ["a"], steps: ["b"], files: ["habits.py"], learn: ["json"] }, NEW_TASK_SCHEMA.schema)).toBe(true);
    expect(fits({ verdict: "needs work", reasons: ["r"], brief: "b", next: [{ title: "t", about: "a" }] }, WRAP_UP_SCHEMA.schema)).toBe(true);
    expect(fits({ verdict: "maybe", reasons: [], brief: "", next: [] }, WRAP_UP_SCHEMA.schema)).toBe(false);
  });

  it("every schema has a name the servers accept", () => {
    for (const shape of [HINT_LADDER_SCHEMA, ANOTHER_WAY_SCHEMA, LINE_NOTES_SCHEMA, PLAN_SCHEMA, NEW_TASK_SCHEMA, WRAP_UP_SCHEMA]) {
      expect(shape.name).toMatch(/^[a-z0-9_-]{1,64}$/);
    }
  });
});
