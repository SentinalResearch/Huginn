/**
 * Project screen: asks a model role one question per "state key" and remembers the answer.
 *
 * The brief on the Project page should not be written again on every visit, only when the
 * project changed. So the caller passes a key that sums up the state (see brief.ts); while the
 * key stays the same, the remembered answer is shown. The memory lives in this hook (the screen
 * stays mounted), so it lasts while the app is open.
 *
 * Side effects: one model call (model_settings' `chat`) per new key, while `enabled`.
 */
import { useEffect, useRef, useState } from "react";
import { ChatMessage, ChatOptions, ModelSettingsHandle, Role, chat } from "../../modules/model_settings";

/** Where an answer is: not asked, being asked, ready, failed, or no model chosen for the role. */
export type CachedAnswer =
  | { state: "idle" }
  | { state: "asking" }
  | { state: "done"; text: string }
  | { state: "failed"; error: string }
  | { state: "no-model" };

/** Removes inline thinking (<think>…</think>) that some models put in the answer itself. */
export function withoutThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/**
 * The answer for `key`, asking `role` when the key is new.
 *
 * @param key Sums up what the answer depends on; null means "nothing to ask yet".
 * @param messages Builds the question; called only when a call is made.
 * @param override Options that replace the role's own (e.g. thinking off), or undefined.
 * @param enabled Ask only while true (the screen is showing).
 */
export function useCachedAnswer(
  models: ModelSettingsHandle,
  role: Role,
  key: string | null,
  messages: () => ChatMessage[],
  override: Partial<ChatOptions> | undefined,
  enabled: boolean,
): CachedAnswer {
  const remembered = useRef(new Map<string, CachedAnswer>());
  const [, setVersion] = useState(0);
  // The latest builder, so the effect below does not re-run when the caller makes a new function.
  const build = useRef(messages);
  build.current = messages;
  const call = models.choiceFor(role);

  useEffect(() => {
    if (!enabled || key === null || !call) return;
    const known = remembered.current.get(key);
    if (known && known.state !== "failed") return;
    const store = (answer: CachedAnswer) => {
      remembered.current.set(key, answer);
      setVersion((v) => v + 1);
    };
    store({ state: "asking" });
    chat(call.endpoint, call.model, build.current(), { ...call.options, ...override })
      .then((reply) => store({ state: "done", text: withoutThinking(reply.text) }))
      .catch((error) => store({ state: "failed", error: String(error) }));
    // `override` is a constant object from the caller; the key decides when to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, call?.endpoint.id, call?.model]);

  if (!call) return { state: "no-model" };
  if (key === null) return { state: "idle" };
  return remembered.current.get(key) ?? { state: "idle" };
}
