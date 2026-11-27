/**
 * `mentor_chat` module: the Mentor panel on the right of the editor.
 *
 * A chat with the Mentor (quick, no thinking by default) or the Planner (thinks first). Each
 * question is sent with the open file, so "why does this fail?" just works. Answers stream in
 * with a progress bar, any thinking shows folded above the answer, and Stop ends an answer early.
 * If the role's model isn't loaded, the panel offers to load it, with progress.
 *
 * Uses model_settings for calls and prompts for the instructions; both through their index.
 */
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { ModelSettingsHandle, describeProgress, isActive, jobKey, progressOf, useStreamedAnswer } from "../model_settings";
import { CodeContext, mentorSystemPrompt, plannerSystemPrompt } from "../prompts";
import { ProgressBar } from "../ui_kit";
import { ChatTurn, buildMessages, formatDuration, newTurnId } from "./conversation";
import { MarkdownView } from "./MarkdownView";

export interface MentorPanelProps {
  models: ModelSettingsHandle;
  /** Returns the open file to send with each question, or null when none is open. */
  getContext: () => CodeContext | null;
  /** Increases each time ⌘K is pressed; the panel then focuses its input. */
  focusSignal: number;
  /** Told what the panel is doing ("Mentor writing…"), or null when idle, for the toolbar. */
  onActivity?: (activity: string | null) => void;
}

/** Short words for each answer phase, for the toolbar's activity box. */
const PHASE_WORD: Partial<Record<string, string>> = { waiting: "loading", thinking: "thinking", writing: "writing" };

type ChatRole = "mentor" | "planner";

const ROLE_TITLE: Record<ChatRole, string> = { mentor: "Mentor", planner: "Planner" };

export function MentorPanel({ models, getContext, focusSignal, onActivity }: MentorPanelProps) {
  const [role, setRole] = useState<ChatRole>("mentor");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const answer = useStreamedAnswer();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const call = models.choiceFor(role);
  const active = isActive(answer.state);

  // ⌘K: focus the question box.
  useEffect(() => {
    if (focusSignal > 0) inputRef.current?.focus();
  }, [focusSignal]);

  // Report what we're doing to the toolbar, e.g. "Mentor thinking…".
  const phase = answer.state.phase;
  useEffect(() => {
    const word = PHASE_WORD[phase];
    onActivity?.(word ? `${ROLE_TITLE[role]} ${word}…` : null);
  }, [phase, role, onActivity]);

  // Keep the newest words in view while an answer streams.
  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight });
  }, [turns.length, answer.state.text, answer.state.reasoning]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const question = draft.trim();
    if (!question || !call || active) return;

    const asked: ChatTurn = { id: newTurnId(), from: "you", role, text: question };
    const history = [...turns, asked];
    setTurns(history);
    setDraft("");

    const context = getContext();
    const system = role === "mentor" ? mentorSystemPrompt(context) : plannerSystemPrompt(context);
    const reply = await answer.start(call.endpoint, call.model, buildMessages(system, history), call.options);
    // Servers load a model on first use, so its "loaded" state may have changed: check again.
    models.recheck(call.endpoint);
    if (!reply) return; // The error shows under the progress bar.

    const meta = [call.model, formatDuration(reply.millis), reply.finish === "cancelled" ? "stopped" : reply.finish === "length" ? "hit the length limit" : ""]
      .filter(Boolean)
      .join(" · ");
    setTurns((t) => [...t, { id: newTurnId(), from: "assistant", role, text: reply.text, reasoning: reply.reasoning, meta }]);
  }

  /** Enter sends; Shift+Enter makes a new line. */
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  }

  const state = answer.state;
  // While streaming, and after a failure, show the live answer below the saved turns.
  const showLive = active || state.phase === "failed";

  return (
    <section className="mentor">
      <header className="mhd">
        <span className="spark" aria-hidden>✦</span>
        <h3>{ROLE_TITLE[role]}</h3>
        <div className="seg">
          {(["mentor", "planner"] as ChatRole[]).map((r) => (
            <button key={r} className={r === role ? "on" : ""} onClick={() => setRole(r)} disabled={active}>
              {ROLE_TITLE[r]}
            </button>
          ))}
        </div>
      </header>

      <ModelLine models={models} role={role} />

      <div className="feed" ref={feedRef}>
        {turns.length === 0 && !showLive && (
          <p className="muted feed-empty">
            {role === "mentor"
              ? "Ask about the code you're writing. The mentor sees the open file and guides you rather than writing it for you."
              : "Ask the planner to shape an idea into goals and tasks, or what to do next. It thinks first, so answers take longer."}
          </p>
        )}
        {turns.map((turn) => (
          <TurnView key={turn.id} turn={turn} />
        ))}
        {showLive && (
          <div className="turn assistant">
            <ProgressBar value={call ? progressOf(state, call.choice.maxTokens) : null} label={describeProgress(state, answer.now)} />
            {state.reasoning && (
              <details open={state.phase === "thinking"}>
                <summary>Thinking…</summary>
                <pre className="thinking">{state.reasoning}</pre>
              </details>
            )}
            {state.text && <MarkdownView text={state.text} />}
          </div>
        )}
      </div>

      <form className="ask" onSubmit={send}>
        <textarea
          ref={inputRef}
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={call ? `Ask the ${ROLE_TITLE[role].toLowerCase()}… (⌘K)` : "Choose a model for this role in Models"}
          disabled={!call}
        />
        <div className="row">
          {turns.length > 0 && !active && (
            <button type="button" className="btn sm" onClick={() => setTurns([])}>Clear</button>
          )}
          <span className="grow" />
          {active ? (
            <button type="button" className="btn sm" onClick={answer.stop}>Stop</button>
          ) : (
            <button type="submit" className="btn sm pri" disabled={!draft.trim() || !call}>Send</button>
          )}
        </div>
      </form>
    </section>
  );
}

/** One saved message: yours as a bubble, the assistant's as Markdown with folded thinking. */
function TurnView({ turn }: { turn: ChatTurn }) {
  if (turn.from === "you") return <div className="turn you">{turn.text}</div>;
  return (
    <div className="turn assistant">
      {turn.reasoning && (
        <details>
          <summary>Thought for about {Math.round(turn.reasoning.length / 4)} tokens</summary>
          <pre className="thinking">{turn.reasoning}</pre>
        </details>
      )}
      {turn.text ? <MarkdownView text={turn.text} /> : <p className="muted">(No answer text.)</p>}
      {turn.meta && <small className="turn-meta">{turn.meta}</small>}
    </div>
  );
}

/** Which model answers, whether it's loaded, and a Load button with progress if it isn't. */
function ModelLine({ models, role }: { models: ModelSettingsHandle; role: ChatRole }) {
  const call = models.choiceFor(role);
  const [now, setNow] = useState(Date.now());
  const job = call ? models.jobs[jobKey(call.endpoint.id, call.model)] : undefined;
  const loading = !!job && !job.error;

  useEffect(() => {
    if (!loading) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [loading]);

  if (!call) return <div className="model-line muted">No model chosen. Pick one in Models.</div>;
  const loaded = models.isLoaded(role);
  const thinking = call.choice.thinking === "off" ? "no thinking" : `thinking ${call.choice.thinking}`;
  return (
    <div className="model-line">
      <span className={loaded ? "dot" : "dot idle"} />
      <span className="grow">
        {call.model} · {thinking}
      </span>
      {!loaded && !loading && (
        <button className="btn sm" onClick={() => models.setLoaded(call.endpoint, call.model, true)}>Load</button>
      )}
      {loading && <ProgressBar value={null} label={`Loading… ${Math.round((now - job.startedAt) / 1000)} s`} />}
      {job?.error && <small className="bad">{job.error}</small>}
    </div>
  );
}
