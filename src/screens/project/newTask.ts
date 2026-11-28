/**
 * Project screen: "+ Add a task". The person writes one sentence; the model maps it into a full
 * task (what, done when, steps, files, what it teaches) as strict JSON.
 *
 * Two pure halves, tested in newTask.test.ts: `newTaskPrompt` builds the messages, and
 * `parseTaskReply` reads the reply. The reader is forgiving about wrapping (``` fences, a
 * sentence before the JSON, which small local models often add) but strict about content:
 * only strings are kept, lists are capped, and a missing title falls back to the sentence.
 * ProjectScreen.tsx sends the call and saves the result.
 */
import type { ChatMessage } from "../../modules/model_settings";
import { Plan, extractJsonObject } from "../../modules/project_space";
import type { TaskDraft } from "./planEdit";

/** Longest lists kept from the model, so a rambling reply can't flood the ticket. */
const MAX_DONE_WHEN = 4;
const MAX_STEPS = 6;
const MAX_FILES = 5;
const MAX_LEARN = 3;
/** Longest title kept, in characters. */
const MAX_TITLE = 80;

/** The messages that ask the model to turn `sentence` into a task for `milestoneName`. */
export function newTaskPrompt(plan: Plan, milestoneName: string, sentence: string): ChatMessage[] {
  const files = plan.layoutFiles?.length ? plan.layoutFiles.join(", ") : "none planned yet";
  const system =
    "You turn a student's one-sentence task into a small, clear ticket for a Python project. " +
    "Answer with one JSON object only, no other text, in exactly this shape:\n" +
    '{"title": "short imperative title, under 8 words", "what": "one sentence: what works when it is done", ' +
    '"doneWhen": ["a check the student can verify", "..."], "steps": ["a small step", "..."], ' +
    '"files": ["relative/path.py"], "learn": ["one Python concept"]}\n' +
    "Rules: 2 to 3 doneWhen items, 2 to 4 steps, steps are hints not code, files are paths relative to the project " +
    "and prefer the project's own files, 1 or 2 learn items.";
  const user = `Project: ${plan.title || "a Python project"}\nMilestone: ${milestoneName}\nProject files: ${files}\n\nTask: ${sentence}`;
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** The strings in a JSON value that is a list, trimmed, empty ones dropped, at most `max`. */
function stringList(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, max);
}

/** A trimmed string from a JSON value, or "" when it is not a string. */
function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** A task that holds only the sentence, for when the model is missing or its reply is unusable. */
export function plainTask(sentence: string): TaskDraft {
  return { title: sentence.trim().slice(0, MAX_TITLE), what: sentence.trim(), doneWhen: [], steps: [], files: [], learn: [] };
}

/**
 * Reads the model's reply into a task. Returns null when the reply holds no JSON object, so
 * the caller can fall back to `plainTask`. Never throws.
 */
export function parseTaskReply(reply: string, sentence: string): TaskDraft | null {
  const json = extractJsonObject(reply);
  if (!json) return null;
  const title = text(json.title).slice(0, MAX_TITLE) || plainTask(sentence).title;
  return {
    title,
    what: text(json.what) || sentence.trim(),
    doneWhen: stringList(json.doneWhen, MAX_DONE_WHEN),
    steps: stringList(json.steps, MAX_STEPS),
    // Paths are relative to the project: drop a leading "./" or "/" the model may add.
    files: stringList(json.files, MAX_FILES).map((path) => path.replace(/^\.?\/+/, "")),
    learn: stringList(json.learn, MAX_LEARN),
  };
}
