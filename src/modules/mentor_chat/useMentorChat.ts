/**
 * `mentor_chat` module: asking the Mentor a question and streaming its answer into the feed.
 *
 * Each question goes in as a `.u.you` bubble with its "habits.py:16" chip; the answer streams
 * (shown live by MentorFeed.tsx) and is added as a `.m` item when it ends. The Mentor is sent
 * the open file, the current task, the project's learning mode, and, when "Include terminal" is
 * on, the latest failures and what the terminal showed lately.
 *
 * Uses model_settings (useStreamedAnswer, choiceFor("mentor")) and prompts, through their index.
 */
import { useCallback, useEffect } from "react";
import type { ChecksState } from "../checks";
import type { ModelSettingsHandle, StreamedAnswer } from "../model_settings";
import { isActive, useStreamedAnswer } from "../model_settings";
import type { Plan } from "../project_space";
import type { CodeContext } from "../prompts";
import { fileReminder, mentorSystemPrompt } from "../prompts";
import { refLabel, taskLine, terminalSummary } from "./context";
import { ChatTurn, buildMessages } from "./conversation";
import { FeedItem, newItemId } from "./feed";
import type { MentorFeedHandle } from "./useMentorFeed";

/** What useMentorChat needs. */
export interface MentorChatInput {
  models: ModelSettingsHandle;
  feed: MentorFeedHandle;
  getContext: () => CodeContext | null;
  checks?: ChecksState;
  plan?: Plan | null;
  /** The "Include terminal" toggle. */
  includeTerminal: boolean;
  /** What the terminal showed lately (run_records), sent with "Include terminal"; "" or missing for none. */
  getTerminalOutput?: () => string;
}

/** What useMentorChat returns. */
export interface MentorChat {
  /** The live answer (phase, text so far); see model_settings' StreamState. */
  answer: StreamedAnswer;
  /** True while an answer streams. */
  streaming: boolean;
  /**
   * Sends a question. `attached` (optional) is extra text the model gets with it but the chat
   * doesn't show, e.g. files mentioned with "@". Does nothing when the question is blank, no
   * Mentor model is chosen, or an answer is streaming.
   */
  ask: (question: string, attached?: string) => Promise<void>;
}

/** The past conversation, from the feed, in the shape buildMessages wants. Events are left out. */
function turnsFrom(items: FeedItem[]): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const item of items) {
    if (item.kind === "you") turns.push({ id: item.id, from: "you", role: "mentor", text: item.text });
    if (item.kind === "mentor") turns.push({ id: item.id, from: "assistant", role: "mentor", text: item.text });
  }
  return turns;
}

/** The quiet line under an answer that ended early, or "". */
function finishNote(finish: string): string {
  if (finish === "cancelled") return "Stopped.";
  if (finish === "length") return 'Cut off at the length limit. Raise "Max length" for the Mentor in Models.';
  return "";
}

/**
 * The Mentor's chat. Side effects: model calls (streaming), feed updates, and a re-check of the
 * endpoint after each answer (servers load a model on first use, which changes its state).
 */
export function useMentorChat({ models, feed, getContext, checks, plan, includeTerminal, getTerminalOutput }: MentorChatInput): MentorChat {
  const answer = useStreamedAnswer();
  const streaming = isActive(answer.state);
  const { add, itemsRef } = feed;

  // A failed answer becomes a quiet item with the error, so the feed keeps its order.
  const { phase, error, text } = answer.state;
  useEffect(() => {
    if (phase === "failed") add({ id: newItemId(), at: Date.now(), kind: "mentor", text, reasoning: "", note: `Couldn't get an answer: ${error}` });
  }, [phase, error, text, add]);

  const ask = useCallback(
    async (question: string, attached = "") => {
      const call = models.choiceFor("mentor");
      if (!question.trim() || !call || streaming) return;
      const context = getContext();
      const asked: FeedItem = { id: newItemId(), at: Date.now(), kind: "you", text: question.trim(), ref: refLabel(context) };
      const history = turnsFrom([...itemsRef.current, asked]);
      add(asked);

      const system = mentorSystemPrompt(context, {
        task: taskLine(plan),
        terminal: includeTerminal ? terminalSummary(checks) : "",
        terminalOutput: includeTerminal ? (getTerminalOutput?.() ?? "") : "",
        learningMode: !!plan?.learningMode,
      });
      const messages = buildMessages(system, history);
      // Remind the model, in the newest message only, that it already has the file (not shown in the chat).
      const last = messages[messages.length - 1];
      if (last?.role === "user") last.content += attached + fileReminder(context);
      const reply = await answer.start(call.endpoint, call.model, messages, call.options);
      models.recheck(call.endpoint);
      if (!reply) return; // The effect above adds the error.
      add({ id: newItemId(), at: Date.now(), kind: "mentor", text: reply.text, reasoning: reply.reasoning, note: finishNote(reply.finish) });
    },
    [models, streaming, getContext, itemsRef, add, plan, includeTerminal, checks, answer, getTerminalOutput],
  );

  return { answer, streaming, ask };
}
