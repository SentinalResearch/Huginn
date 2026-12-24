/**
 * `model_settings` module: asks the person before an automatic question goes to the cloud.
 *
 * Some pages ask the Mentor by themselves when they open (the project brief, the wrap-up). With a
 * local model that costs nothing. With OpenRouter it would send the project's contents without
 * anyone asking, and use up the day's free questions, so the page shows a button instead.
 */
import { useCallback, useState } from "react";
import { isCloud } from "./cloud";
import type { RoleCall } from "./useModelSettings";

/** What the hook returns. */
export interface AskFirst {
  /** True when the question may be sent now: the model is local, or the person pressed the button. */
  allowed: boolean;
  /** For the button: allows the question for the current key, once. */
  ask: () => void;
  /** Call when the question is sent, so a failure is not asked again without a new press. */
  sent: () => void;
}

/**
 * @param call The model that would answer, or null when none is chosen.
 * @param key Sums up what is asked; permission for one key does not count for the next.
 */
export function useAskFirst(call: RoleCall | null, key: string | null): AskFirst {
  const [allowedFor, setAllowedFor] = useState<string | null>(null);
  const place = call ? `${call.endpoint.id}|${call.model}|${key}` : null;
  const ask = useCallback(() => setAllowedFor(place), [place]);
  const sent = useCallback(() => setAllowedFor(null), []);
  return { allowed: !call || !isCloud(call.endpoint) || (place !== null && allowedFor === place), ask, sent };
}
