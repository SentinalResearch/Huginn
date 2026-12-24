/**
 * `model_settings` module: a React hook for one streaming answer at a time.
 *
 * `start` sends the question and updates `state` as pieces arrive; `stop` asks the model to
 * stop. While an answer is active, the hook re-renders a few times a second so the elapsed time
 * and speed in the progress line keep moving even when no new words arrive.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ChatMessage, ChatStream, ModelReply, streamChat } from "./api";
import type { ChatOptions, Endpoint } from "./settings";
import { IDLE, isActive, streamReducer, StreamState } from "./streamProgress";

/** How often the progress line refreshes while waiting. */
const TICK_MS = 250;

export interface StreamedAnswer {
  state: StreamState;
  /** The current time, refreshed while active; pass it to describeProgress. */
  now: number;
  /** Starts a new answer, stopping any previous one. Resolves with the reply, or null on failure. */
  start: (endpoint: Endpoint, model: string, messages: ChatMessage[], options: ChatOptions) => Promise<ModelReply | null>;
  stop: () => void;
  /** Why the latest answer failed, or "". Right as soon as `start` resolves, before `state` redraws. */
  lastError: () => string;
}

export function useStreamedAnswer(): StreamedAnswer {
  const [state, dispatch] = useReducer(streamReducer, IDLE);
  const [now, setNow] = useState(Date.now());
  const current = useRef<ChatStream | null>(null);
  const error = useRef("");

  // Keep the clock moving while an answer is active.
  const active = isActive(state);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [active]);

  const stop = useCallback(() => current.current?.stop(), []);

  const start = useCallback(async (endpoint: Endpoint, model: string, messages: ChatMessage[], options: ChatOptions) => {
    current.current?.stop();
    error.current = "";
    dispatch({ type: "started", now: Date.now() });
    const stream = streamChat(endpoint, model, messages, options, (kind, text) => dispatch({ type: "piece", kind, text, now: Date.now() }));
    current.current = stream;
    try {
      const reply = await stream.done;
      if (current.current === stream) dispatch({ type: "finished", reply, now: Date.now() });
      return reply;
    } catch (failure) {
      if (current.current === stream) {
        error.current = String(failure);
        dispatch({ type: "failed", error: error.current, now: Date.now() });
      }
      return null;
    }
  }, []);

  // Stop any answer still running when the component goes away.
  useEffect(() => () => current.current?.stop(), []);

  const lastError = useCallback(() => error.current, []);

  return { state, now, start, stop, lastError };
}
