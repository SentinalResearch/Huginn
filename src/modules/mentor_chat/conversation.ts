/**
 * `mentor_chat` module: the conversation and what gets sent to the model.
 *
 * useMentorChat.ts turns the feed's questions and answers into ChatTurns and calls
 * buildMessages; events, hints and ideas are never sent as history.
 *
 * Pure functions; tested in conversation.test.ts.
 */

/** One message in the chat panel. */
export interface ChatTurn {
  id: string;
  from: "you" | "assistant";
  /** Which role answered (or was asked): "mentor" or "planner". */
  role: "mentor" | "planner";
  text: string;
  /** The model's thinking, shown folded. Never sent back to the model. */
  reasoning?: string;
  /** A short line such as "qwen3.8-27b · 3.1 s". */
  meta?: string;
}

/** A message in the format the model API expects. */
export interface ApiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * How many past turns are sent with each question. Older ones are dropped, because local
 * models have small context windows and the open file already takes room.
 */
export const HISTORY_TURNS = 10;

/**
 * Builds the messages for a request: the system prompt, then the latest turns.
 * Thinking is left out: it is long and models don't need their old thinking back.
 */
export function buildMessages(system: string, turns: ChatTurn[]): ApiMessage[] {
  const recent = turns.slice(-HISTORY_TURNS).filter((t) => t.text.trim());
  return [
    { role: "system", content: system },
    ...recent.map((t): ApiMessage => ({ role: t.from === "you" ? "user" : "assistant", content: t.text })),
  ];
}

/** A short unique id for a turn. */
export function newTurnId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** "3.1 s" or "820 ms", for the line under an answer. */
export function formatDuration(millis: number): string {
  return millis < 1000 ? `${millis} ms` : `${(millis / 1000).toFixed(1)} s`;
}
