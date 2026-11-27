/**
 * `model_settings` module: the state of a streaming answer, and how to show its progress.
 *
 * An answer moves through phases:
 *   waiting  → nothing has arrived yet: the server is loading the model or reading the question
 *   thinking → thinking text is arriving (thinking models only)
 *   writing  → answer text is arriving
 *   done | stopped | failed
 *
 * Servers don't say how long an answer will be, so the progress bar compares tokens so far with
 * the role's length limit. Tokens are estimated from characters (about 4 per token in English
 * and code), which is close enough for a progress bar.
 *
 * Pure functions only; tested in streamProgress.test.ts. useStreamedAnswer.ts wires them to React.
 */
import type { ModelReply } from "./api";

export type StreamPhase = "idle" | "waiting" | "thinking" | "writing" | "done" | "stopped" | "failed";

export interface StreamState {
  phase: StreamPhase;
  text: string;
  reasoning: string;
  /** Times in milliseconds (Date.now()). */
  startedAt: number;
  firstPieceAt: number | null;
  endedAt: number | null;
  error: string;
  /** From the server: "stop", "length" (hit the limit), "cancelled", or "". */
  finish: string;
}

export const IDLE: StreamState = {
  phase: "idle",
  text: "",
  reasoning: "",
  startedAt: 0,
  firstPieceAt: null,
  endedAt: null,
  error: "",
  finish: "",
};

/** Average characters per token, for estimating. */
export const CHARS_PER_TOKEN = 4;

export type StreamAction =
  | { type: "started"; now: number }
  | { type: "piece"; kind: "reasoning" | "text"; text: string; now: number }
  | { type: "finished"; reply: ModelReply; now: number }
  | { type: "failed"; error: string; now: number };

/** Returns the new state after `action`. */
export function streamReducer(state: StreamState, action: StreamAction): StreamState {
  switch (action.type) {
    case "started":
      return { ...IDLE, phase: "waiting", startedAt: action.now };
    case "piece": {
      const firstPieceAt = state.firstPieceAt ?? action.now;
      if (action.kind === "reasoning") return { ...state, firstPieceAt, phase: "thinking", reasoning: state.reasoning + action.text };
      return { ...state, firstPieceAt, phase: "writing", text: state.text + action.text };
    }
    case "finished":
      // Keep the streamed text; the final reply is the same, but use it if pieces were missed.
      return {
        ...state,
        phase: action.reply.finish === "cancelled" ? "stopped" : "done",
        text: action.reply.text || state.text,
        reasoning: action.reply.reasoning || state.reasoning,
        finish: action.reply.finish,
        endedAt: action.now,
      };
    case "failed":
      return { ...state, phase: "failed", error: action.error, endedAt: action.now };
  }
}

/** True while an answer is on its way. */
export function isActive(state: StreamState): boolean {
  return state.phase === "waiting" || state.phase === "thinking" || state.phase === "writing";
}

/** Estimated tokens so far, thinking included (it counts toward the length limit). */
export function tokensSoFar(state: StreamState): number {
  return Math.round((state.text.length + state.reasoning.length) / CHARS_PER_TOKEN);
}

/**
 * How full the progress bar is, from 0 to 1, or null for "unknown" (an animated bar), which is
 * what we show while waiting for the first piece.
 */
export function progressOf(state: StreamState, maxTokens: number): number | null {
  if (state.phase === "waiting") return null;
  if (!isActive(state)) return 1;
  return Math.min(0.98, tokensSoFar(state) / Math.max(1, maxTokens));
}

/** Whole seconds between two times, for labels. */
function seconds(from: number, to: number): string {
  return `${Math.max(0, Math.round((to - from) / 1000))} s`;
}

/** Tokens per second while writing, a useful speed measure for comparing models. */
export function tokensPerSecond(state: StreamState, now: number): number {
  if (!state.firstPieceAt) return 0;
  const elapsed = ((state.endedAt ?? now) - state.firstPieceAt) / 1000;
  return elapsed > 0.5 ? Math.round(tokensSoFar(state) / elapsed) : 0;
}

/** A short line under the progress bar. */
export function describeProgress(state: StreamState, now: number): string {
  const total = seconds(state.startedAt, state.endedAt ?? now);
  switch (state.phase) {
    case "idle":
      return "";
    case "waiting":
      return `Loading the model and reading your question… ${total}`;
    case "thinking":
      return `Thinking… ${tokensSoFar(state)} tokens · ${total}`;
    case "writing":
      return `Writing… ${tokensPerSecond(state, now)} tokens/s · ${total}`;
    case "done":
      return state.finish === "length"
        ? `Stopped at the length limit after ${total}. Raise "Max length" in Models for longer answers.`
        : `Done in ${total} · ${tokensPerSecond(state, now)} tokens/s`;
    case "stopped":
      return `Stopped after ${total}`;
    case "failed":
      return state.error;
  }
}
