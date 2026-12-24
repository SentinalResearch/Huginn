/**
 * `mentor_chat` module: the hint ladder (mockup `.hint`, "Hint 1 of 4", "Next hint →").
 *
 * When the person asks for a hint (the composer's Hint button, or "Get a hint" under a failing
 * test run), the Mentor model writes four graded hints in one call: nudge, concept, example,
 * fix. In Learn mode the fix is said in words, not code, and only the first hint shows; each
 * "Next hint →" reveals one more, so the answer never comes first. In Build mode all four show
 * at once, ending with the fix in code. Thinking is turned off and the answer is JSON, held to HINT_LADDER_SCHEMA by JSON mode (read in hints.ts).
 *
 * Uses model_settings (chat, choiceFor("mentor")) and prompts, through their index.
 */
import { useCallback, useState } from "react";
import type { ChecksState } from "../checks";
import type { ModelSettingsHandle } from "../model_settings";
import { chat } from "../model_settings";
import type { Plan } from "../project_space";
import { isLearning } from "../project_space";
import type { CodeContext } from "../prompts";
import { HINT_LADDER_SCHEMA, hintLadderPrompt } from "../prompts";
import { taskLine, terminalSummary, withCodeRoom } from "./context";
import { HintItem, newItemId } from "./feed";
import { parseHints } from "./hints";
import type { MentorFeedHandle } from "./useMentorFeed";

/** Room for four short hints as JSON; low so a small model stays brief. */
const HINT_MAX_TOKENS = 700;
/** Low temperature: hints should be steady, not creative. */
const HINT_TEMPERATURE = 0.2;

/** What useHints needs. */
export interface HintsInput {
  models: ModelSettingsHandle;
  feed: MentorFeedHandle;
  getContext: () => CodeContext | null;
  checks?: ChecksState;
  plan?: Plan | null;
}

/** What useHints returns. */
export interface Hints {
  /** True while the model writes a ladder. */
  busy: boolean;
  /** Starts a new ladder about `question` (or, when "", the latest failure or the task). */
  requestHint: (question: string) => Promise<void>;
  /** Reveals the next hint of the ladder with this id. */
  nextHint: (id: string) => void;
}

/**
 * The hint ladder. Side effects: one model call per ladder, feed updates.
 * Failing tests are always included, whatever the "Include terminal" toggle says: a hint
 * is usually about exactly that failure.
 */
export function useHints({ models, feed, getContext, checks, plan }: HintsInput): Hints {
  const [busy, setBusy] = useState(false);
  const { add, update } = feed;

  const requestHint = useCallback(
    async (question: string) => {
      const call = models.choiceFor("mentor");
      if (!call || busy) return;
      const item: HintItem = { id: newItemId(), at: Date.now(), kind: "hint", status: "loading", hints: [], shown: 0, error: "" };
      const learning = isLearning(plan);
      add(item);
      setBusy(true);
      const request = { terminal: terminalSummary(checks), task: taskLine(plan), question, mode: plan?.mode };
      const rest = hintLadderPrompt({ ...request, context: null }).map((m) => m.content).join("\n");
      const messages = hintLadderPrompt({ ...request, context: withCodeRoom(getContext(), rest, call.contextTokens, HINT_MAX_TOKENS) });
      const options = { ...call.options, reasoningEffort: "none", maxTokens: HINT_MAX_TOKENS, temperature: HINT_TEMPERATURE, jsonSchema: HINT_LADDER_SCHEMA };
      const change = await chat(call.endpoint, call.model, messages, options)
        .then((reply) => {
          const hints = parseHints(reply.text);
          // Learn: one rung at a time, so the answer never comes first. Build: the whole ladder at once.
          return hints ? { status: "ready" as const, hints, shown: learning ? 1 : hints.length } : { status: "failed" as const, error: "The model's hints didn't come out right. Try again." };
        })
        .catch((error) => ({ status: "failed" as const, error: `Couldn't get a hint: ${String(error)}` }));
      update(item.id, (old) => (old.kind === "hint" ? { ...old, ...change } : old));
      setBusy(false);
    },
    [models, busy, add, update, getContext, checks, plan],
  );

  const nextHint = useCallback(
    (id: string) => update(id, (old) => (old.kind === "hint" ? { ...old, shown: Math.min(old.shown + 1, old.hints.length) } : old)),
    [update],
  );

  return { busy, requestHint, nextHint };
}
