/**
 * `terminal` module: asks the Mentor model to read a failing test run, for the
 * "Mentor read this run: …" line under the Terminal panel. Used by TerminalSheet.tsx.
 *
 * One call per failing run (keyed by when it finished), with thinking off so the line shows up
 * within a moment. No line when the run passed, no Mentor model is set up, or the call fails:
 * the line is a bonus, never a blocker.
 */
import { useEffect, useState } from "react";
import type { TestRun } from "../checks";
import { chat, chatOptionsFor } from "../model_settings";
import type { ModelSettingsHandle } from "../model_settings";
import { READING_MAX_TOKENS, cleanReading, runReadingPrompt } from "./runReading";

/**
 * The mentor's one-line reading of `run`, or null.
 * Side effects: one local model call for each new failing run.
 */
export function useRunReading(run: TestRun | null, models: ModelSettingsHandle | undefined): string | null {
  const [reading, setReading] = useState<string | null>(null);
  const failedAt = run && run.failed > 0 ? run.ranAt : null;

  useEffect(() => {
    setReading(null);
    if (!run || failedAt === null || !models) return;
    const call = models.automaticChoiceFor("mentor"); // Local models only: nobody asked for this.
    if (!call) return;
    let current = true; // False once a newer run replaced this one.
    const options = chatOptionsFor({ ...call.choice, thinking: "off", maxTokens: READING_MAX_TOKENS });
    chat(call.endpoint, call.model, runReadingPrompt(run), options)
      .then((reply) => {
        const line = cleanReading(reply.text);
        if (current && line) setReading(line);
      })
      .catch(() => undefined); // No line is the right answer when the model is unavailable.
    return () => {
      current = false;
    };
    // Keyed by the failing run only: a new `models` object each render must not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failedAt]);

  return reading;
}
