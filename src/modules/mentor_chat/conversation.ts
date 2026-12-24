/**
 * `mentor_chat` module: the conversation and what gets sent to the model.
 *
 * useMentorChat.ts turns the feed's questions and answers into ChatTurns and calls
 * buildMessages; events, hints and ideas are never sent as history.
 *
 * Everything is measured to fit the model's context window (prompts/budget.ts): a server refuses
 * a question that is too long, and Ollama does so from about 12,000 characters of code with its
 * smallest window.
 *
 * Pure functions; tested in conversation.test.ts.
 */
import { CodeContext, MentorExtras, directionReminder, estimateTokens, fileReminder, mentorSystemPrompt, questionRoom } from "../prompts";
import { MentionedFile, attachmentBlock } from "./composerTokens";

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

/** The newest turns that together take at most `maxTokens`; the older ones are dropped. */
function newestTurns(turns: ChatTurn[], maxTokens: number): ChatTurn[] {
  let room = maxTokens;
  let start = turns.length;
  while (start > 0 && estimateTokens(turns[start - 1].text) <= room) {
    start--;
    room -= estimateTokens(turns[start].text);
  }
  return turns.slice(start);
}

/** What goes into one question to the Mentor. */
export interface MentorQuestion {
  question: string;
  /** Files mentioned with "@". */
  files: MentionedFile[];
  /** The conversation before this question, oldest first. */
  earlier: ChatTurn[];
  /** The open file, or null. */
  context: CodeContext | null;
  extras: MentorExtras;
  /** The model's context window and the longest answer allowed, in tokens. */
  contextTokens: number;
  answerTokens: number;
}

/** Shares of the room left after the rules and the question; the open file gets the rest. */
const MENTIONS_SHARE = 1 / 3;
const HISTORY_SHARE = 1 / 3;

/**
 * The messages for one question, cut to fit the model. The rules, the terminal lines and the
 * question always go in whole. What is left is shared: up to a third for mentioned files, up to a third
 * of the rest for earlier turns, and everything still unused for the open file, around the cursor.
 */
export function mentorMessages(ask: MentorQuestion): ApiMessage[] {
  const { question, files, earlier, context, extras } = ask;
  const reminder = fileReminder(context) + directionReminder(question);
  const always = mentorSystemPrompt(null, extras) + question + reminder;
  let room = Math.max(0, questionRoom(ask.contextTokens, ask.answerTokens) - estimateTokens(always));

  const attached = attachmentBlock(files, room * MENTIONS_SHARE);
  room = Math.max(0, room - estimateTokens(attached));
  const history = newestTurns(earlier.slice(1 - HISTORY_TURNS), room * HISTORY_SHARE);
  room -= history.reduce((sum, turn) => sum + estimateTokens(turn.text), 0);

  const system = mentorSystemPrompt(context && { ...context, maxTokens: room }, extras);
  // The model reads the files and the reminders with the question; the chat doesn't show them.
  return [...buildMessages(system, history), { role: "user", content: question + attached + reminder }];
}

/** A short unique id for a turn. */
export function newTurnId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** "3.1 s" or "820 ms", for the line under an answer. */
export function formatDuration(millis: number): string {
  return millis < 1000 ? `${millis} ms` : `${(millis / 1000).toFixed(1)} s`;
}
