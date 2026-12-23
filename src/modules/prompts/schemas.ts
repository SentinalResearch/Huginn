/**
 * `prompts` module: the JSON shapes the model must answer in ("JSON mode").
 *
 * Several prompts ask for JSON: the hint ladder, "Another way", the Map's line notes, the plan,
 * a new task, and the Close page's wrap-up. Asking in words alone is not enough for small local
 * models: they add prose, ``` fences, or stop mid-bracket. So each call also sends one of these
 * schemas as the request's `response_format` (model_settings' `ChatOptions.jsonSchema`), and
 * the server turns it into a grammar the model cannot leave. Ollama and LM Studio both accept
 * this "json_schema" form (Ollama tested 2026-11-29); a server that refuses it is asked again
 * without it (model_client.rs), and the readers stay forgiving for that case.
 *
 * Each schema mirrors the example in its prompt and what its reader accepts:
 *   HINT_LADDER_SCHEMA → mentor_chat/hints.ts       ANOTHER_WAY_SCHEMA → mentor_chat/ideas.ts
 *   LINE_NOTES_SCHEMA  → code_map/lineNotes.ts      PLAN_SCHEMA        → project_space/planDraft.ts
 *   NEW_TASK_SCHEMA    → screens/project/newTask.ts WRAP_UP_SCHEMA     → screens/close/wrapUp.ts
 *   PLAN_CHANGE_SCHEMA → project_space/planDraft.ts (a revision)
 * Change a prompt's JSON, its schema here, and its reader together.
 *
 * Plain data only, so this module still depends on nothing; tested in schemas.test.ts.
 */
import { HINT_STEPS } from "./prompts";

/** A named JSON Schema, the same shape as model_settings' `JsonSchema` (repeated to stay independent). */
export interface AnswerSchema {
  /** Short name the server may show in its logs. */
  name: string;
  /** The JSON Schema object. */
  schema: Record<string, unknown>;
}

/** A string field. */
const text = { type: "string" };
/** A whole-number field. */
const whole = { type: "integer" };
/** A list of strings. */
const texts = { type: "array", items: text };

/** An object whose `required` fields must be there; other listed fields may be left out. */
function object(properties: Record<string, unknown>, required: string[]): Record<string, unknown> {
  return { type: "object", properties, required };
}

/** The hint ladder: exactly HINT_STEPS hints, nudge first. */
export const HINT_LADDER_SCHEMA: AnswerSchema = {
  name: "hint_ladder",
  schema: object({ hints: { type: "array", items: text, minItems: HINT_STEPS, maxItems: HINT_STEPS } }, ["hints"]),
};

/**
 * "Another way": `found` always; the rest only when found is true. The schema cannot say
 * "only when", so ideas.ts still checks that a found idea has every part.
 */
export const ANOTHER_WAY_SCHEMA: AnswerSchema = {
  name: "another_way",
  schema: object({ found: { type: "boolean" }, fromLine: whole, toLine: whole, newCode: text, why: text }, ["found"]),
};

/** The Map's line notes: a summary and a note per line worth one. */
export const LINE_NOTES_SCHEMA: AnswerSchema = {
  name: "line_notes",
  schema: object({ summary: text, notes: { type: "array", items: object({ line: whole, note: text }, ["line", "note"]) } }, ["summary", "notes"]),
};

/** The fields of one task of a plan. `id` and `status` only matter in a revision. */
const planTaskFields = { id: text, status: { type: "string", enum: ["todo", "doing", "done"] }, title: text, what: text, doneWhen: texts, steps: texts, learn: texts, files: texts };
/** One task of a first plan: everything but `id` and `status` must be there. */
const planTask = object(planTaskFields, ["title", "what", "doneWhen", "steps", "learn", "files"]);

/** The whole plan, as planJsonSystemPrompt's example shows it. */
export const PLAN_SCHEMA: AnswerSchema = {
  name: "project_plan",
  schema: object(
    {
      title: text,
      sessions: whole,
      milestones: { type: "array", items: object({ id: text, name: text, learn: text, files: texts, tasks: { type: "array", items: planTask } }, ["name", "learn", "files", "tasks"]) },
      layout: texts,
      suggestions: texts,
    },
    ["title", "sessions", "milestones", "layout", "suggestions"],
  ),
};

/** A task in a revision: the same fields, but none has to be there (what is left out stays). */
const changedTask = object(planTaskFields, []);

/**
 * Changes to an existing plan, as planChangeSystemPrompt's examples show them. Nothing is
 * required: with PLAN_SCHEMA's required fields the model would have to write the whole plan again,
 * and leaving part of it out is how small models used to wipe it.
 */
export const PLAN_CHANGE_SCHEMA: AnswerSchema = {
  name: "plan_changes",
  schema: object(
    {
      title: text,
      sessions: whole,
      milestones: { type: "array", items: object({ id: text, name: text, learn: text, files: texts, tasks: { type: "array", items: changedTask } }, []) },
      layout: texts,
      remove: texts,
      suggestions: texts,
    },
    [],
  ),
};

/** "+ Add a task": one ticket from one sentence. */
export const NEW_TASK_SCHEMA: AnswerSchema = {
  name: "new_task",
  schema: object({ title: text, what: text, doneWhen: texts, steps: texts, files: texts, learn: texts }, ["title", "what", "doneWhen", "steps", "files", "learn"]),
};

/** The Close page's wrap-up: verdict, reasons, a brief and two next ideas. */
export const WRAP_UP_SCHEMA: AnswerSchema = {
  name: "wrap_up",
  schema: object(
    {
      verdict: { type: "string", enum: ["passed", "needs work"] },
      reasons: texts,
      brief: text,
      next: { type: "array", items: object({ title: text, about: text }, ["title", "about"]) },
    },
    ["verdict", "reasons", "brief", "next"],
  ),
};
