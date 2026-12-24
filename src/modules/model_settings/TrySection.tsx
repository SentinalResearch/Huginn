/**
 * `model_settings` module: "Try a model", the free-form test at the end of the Models settings.
 *
 * The person picks a role, writes any prompt, and watches the answer stream in with a progress
 * line (useStreamedAnswer + streamProgress). Completions does not stream, so its code result
 * is shown when it arrives. Drawn as the mockup's composer (`.comp2`). Side effect: model calls.
 */
import { useState } from "react";
import { CloudNote } from "./CloudNote";
import { completeCode } from "./api";
import { ROLES, Role } from "./settings";
import { describeProgress, isActive, progressOf } from "./streamProgress";
import type { ModelSettingsHandle } from "./useModelSettings";
import { useStreamedAnswer } from "./useStreamedAnswer";
import { ROLE_INFO, Segmented, SetProgress, THINKING_LABEL } from "./viewParts";
import { Icon } from "../ui_kit";

/** Tokens a Completions try may use. */
const CODE_TRY_TOKENS = 200;
/** The prompt the box starts with, so Send works right away. */
const STARTER_PROMPT = "Plan a small Python command line habit tracker: 3 to 5 goals, each with a clear finish line.";

/** Props for TrySection. */
export interface TrySectionProps {
  handle: ModelSettingsHandle;
}

/** The role picker, prompt box and streamed answer. */
export function TrySection({ handle }: TrySectionProps) {
  const [role, setRole] = useState<Role>("planner");
  const [prompt, setPrompt] = useState(STARTER_PROMPT);
  const [codeResult, setCodeResult] = useState("");
  const answer = useStreamedAnswer();
  const call = handle.choiceFor(role);
  const active = isActive(answer.state);

  /** Sends the prompt to the chosen role. */
  function send() {
    if (!call || !prompt.trim()) return;
    if (role === "completions") {
      setCodeResult("…");
      completeCode(call.endpoint, call.model, prompt, "", CODE_TRY_TOKENS)
        .then((reply) => setCodeResult(reply.text))
        .catch((error) => setCodeResult(String(error)));
      return;
    }
    answer.start(call.endpoint, call.model, [{ role: "user", content: prompt }], call.options);
  }

  const { state } = answer;
  return (
    <section className="sets rise" style={{ "--i": 8 } as React.CSSProperties}>
      <p className="over">Try a model</p>
      <div className="comp2 set-try">
        <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ask something…" aria-label="Prompt" />
        <div className="crow">
          <Segmented label="Role" value={role} onChange={setRole} options={ROLES.map((r) => ({ value: r, label: ROLE_INFO[r].title }))} />
          <span className="set-callnote">{call ? `${call.model} · thinking ${THINKING_LABEL[call.choice.thinking].toLowerCase()}` : "No model chosen for this role"}</span>
          <CloudNote call={call} />
          {active && <button className="btn ghost set-sm" onClick={answer.stop}>Stop</button>}
          <button className="send" disabled={!call || active} onClick={send} aria-label="Send">
            <Icon name="arrowUp" />
          </button>
        </div>
      </div>
      {role === "completions" && codeResult && <pre className="set-code">{codeResult}</pre>}
      {role !== "completions" && state.phase !== "idle" && (
        <div className="set-answer">
          <SetProgress value={call ? progressOf(state, call.choice.maxTokens) : null} label={describeProgress(state, answer.now)} done={!active} />
          {state.reasoning && (
            <details open={state.phase === "thinking"}>
              <summary>Thinking ({Math.round(state.reasoning.length / 4)} tokens)</summary>
              <pre className="set-thought">{state.reasoning}</pre>
            </details>
          )}
          {state.text && <pre className="set-text">{state.text}</pre>}
        </div>
      )}
    </section>
  );
}
