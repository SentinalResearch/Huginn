/**
 * `prompts` module: the two short questions the Setup check asks the Mentor, right after its
 * model was chosen: say hello (`mentor.ask("hello")`) and explain the first grey suggestion.
 *
 * Written for small local models: short rules, plain words. Pure; tested in setup.test.ts.
 */
import { mentorSystemPrompt } from "./prompts";
import type { PromptMessage } from "./prompts";

/** The Mentor's first words. Returns the messages to send; the answer is shown as it streams. */
export function setupHelloPrompt(): PromptMessage[] {
  const system =
    "You are the Mentor in Huginn, a learning-first code editor for Python. You run as a local model on the person's own computers. " +
    "They just finished setting up. Greet them in two or three short, friendly sentences: you explain code, ask questions, " +
    "and give the smallest hint that helps; they write the code. No code, no lists.";
  return [{ role: "system", content: system }, { role: "user", content: "hello" }];
}

/** Asks what `code` (a grey suggestion, not taken yet) does. Returns the messages to send. */
export function setupExplainPrompt(code: string): PromptMessage[] {
  return [
    { role: "system", content: mentorSystemPrompt(null, { mode: "learn" }) },
    { role: "user", content: `In two short sentences for a beginner, explain what this line of Python does: \`${code}\`` },
  ];
}
