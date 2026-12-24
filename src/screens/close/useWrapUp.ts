/**
 * Close screen: asks the Mentor model for the wrap-up (review verdict, brief, next ideas; see
 * wrapUp.ts) once per project state, and remembers the answer while the app is open.
 *
 * The Mentor's own options are used, thinking included ("thinking per the role"), because a
 * final review is worth the wait. JSON mode holds the answer to WRAP_UP_SCHEMA, and the length
 * limit is raised to at least WRAP_UP_MIN_TOKENS, since thinking counts toward it and a cut
 * answer has no verdict. The key changes when the plan, tests, problems, git or the
 * code change, so the review is asked again only then. Side effect: one model call per new
 * key; with a cloud model, only after the person presses the button.
 */
import { useEffect, useRef, useState } from "react";
import { ModelSettingsHandle, chat, isCloud, useAskFirst } from "../../modules/model_settings";
import { WRAP_UP_SCHEMA } from "../../modules/prompts";
import type { ReviewState } from "./closeData";
import { CodeFile, WrapUp, codeRoom, parseWrapUp, wrapUpPrompt } from "./wrapUp";

/** Room for the thinking plus the JSON; the role's own limit (1,500 by default) can cut it off. */
const WRAP_UP_MIN_TOKENS = 4000;

/** Where the wrap-up is. */
export type WrapUpAnswer =
  | { state: "waiting" }
  | { state: "asking" }
  | { state: "done"; wrapUp: WrapUp }
  | { state: "failed"; error: string }
  | { state: "no model" }
  /** The model is in the cloud, so the person presses a button first (useAskFirst). */
  | { state: "ask first"; ask: () => void; error?: string };

/** The review line's state for the final checks. */
export function reviewState(answer: WrapUpAnswer): ReviewState {
  if (answer.state === "done") return answer.wrapUp.verdict;
  return answer.state;
}

/**
 * The wrap-up for these facts and this code, asking when they are new.
 * @param facts From `wrapUpFacts`; null while the code is still being read.
 */
export function useWrapUp(models: ModelSettingsHandle, facts: string | null, code: CodeFile[] | null, enabled: boolean): WrapUpAnswer {
  const remembered = useRef(new Map<string, WrapUpAnswer>());
  const [, setVersion] = useState(0);
  const call = models.choiceFor("mentor");
  // The code's size stands in for its content in the key: any edit that matters changes it.
  const key = facts !== null && code !== null ? `${facts}\n${code.map((f) => `${f.path}:${f.text.length}`).join(",")}` : null;
  const permission = useAskFirst(call, key);
  const latestCode = useRef(code);
  latestCode.current = code;

  useEffect(() => {
    if (!enabled || key === null || facts === null || !call || !permission.allowed) return;
    const known = remembered.current.get(key);
    if (known && known.state !== "failed") return;
    const store = (answer: WrapUpAnswer) => {
      remembered.current.set(key, answer);
      setVersion((v) => v + 1);
    };
    permission.sent();
    store({ state: "asking" });
    const options = { ...call.options, maxTokens: Math.max(call.options.maxTokens, WRAP_UP_MIN_TOKENS), jsonSchema: WRAP_UP_SCHEMA };
    const room = codeRoom({ contextTokens: call.contextTokens, options }, wrapUpPrompt(facts, []));
    chat(call.endpoint, call.model, wrapUpPrompt(facts, latestCode.current ?? [], room), options)
      .then((reply) => {
        const wrapUp = parseWrapUp(reply.text);
        store(wrapUp ? { state: "done", wrapUp } : { state: "failed", error: "The mentor's answer was not in the expected form." });
      })
      .catch((error) => store({ state: "failed", error: String(error) }));
    // `facts` is part of `key`; the key decides when to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, call?.endpoint.id, call?.model, permission.allowed]);

  if (!call) return { state: "no model" };
  if (key === null) return { state: "waiting" };
  const known = remembered.current.get(key);
  if (isCloud(call.endpoint) && (!known || known.state === "failed")) return { state: "ask first", ask: permission.ask, error: known?.error };
  return known ?? { state: "waiting" };
}
