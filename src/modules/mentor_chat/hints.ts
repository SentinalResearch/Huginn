/**
 * `mentor_chat` module: reads the hint ladder from the Mentor's answer (mockup `.hint`).
 *
 * The hint prompt (prompts/hintLadderPrompt) asks for four hints as JSON, from a nudge to the
 * fix. The panel reveals them one at a time ("Hint 1 of 4", "Next hint →"), so the person never
 * sees the answer first. Pure; tested in hints.test.ts.
 */
import { HINT_STEPS } from "../prompts";
import { extractJsonObject } from "./modelJson";

/**
 * The hints from a model's answer, in order, trimmed: exactly HINT_STEPS of them, or null when
 * the answer has fewer usable hints (a shorter ladder would skip rungs and jump to the fix).
 * Extra hints beyond HINT_STEPS are dropped. Never throws.
 */
export function parseHints(answer: string): string[] | null {
  const json = extractJsonObject(answer);
  if (!json || !Array.isArray(json.hints)) return null;
  const hints = json.hints.filter((h): h is string => typeof h === "string" && h.trim() !== "").map((h) => h.trim());
  if (hints.length < HINT_STEPS) return null;
  return hints.slice(0, HINT_STEPS);
}
