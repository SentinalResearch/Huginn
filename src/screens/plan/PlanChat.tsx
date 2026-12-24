/**
 * Plan screen: the left column (`.pchat`): the step label, the conversation, the suggestion
 * chips and the composer with its two toggles.
 *
 * Markup and class names follow the mockup's `#v-plan .pchat` (docs/design/mentor-editor.html).
 * Display only: PlanScreen.tsx owns the conversation (usePlanner.ts) and passes it in.
 */
import { CloudNote, type RoleCall } from "../../modules/model_settings";
import { KeyboardEvent, useEffect, useRef, useState } from "react";
import type { ProjectMode } from "../../modules/project_space";
import type { ThreadItem } from "./usePlanner";
import { paragraphs, starSegments } from "./text";
import { Icon } from "../../modules/ui_kit";

/** Props for PlanChat. */
export interface PlanChatProps {
  /** The project folder, already shortened with "~". */
  path: string;
  items: ThreadItem[];
  /** The answer streaming now; "" shows typing dots. */
  pending: { id: number; text: string } | null;
  /** True while the planner is working: sending waits. */
  busy: boolean;
  suggestions: string[];
  /** True when the chips should show (after the plan is drawn). */
  suggestionsOn: boolean;
  /** Build or Learn, chosen in the composer before (or while) planning. */
  mode: ProjectMode;
  onMode: (mode: ProjectMode) => void;
  starterFiles: boolean;
  onToggleStarterFiles: () => void;
  /** The Planner's model, to say when messages leave this Mac; null when none is chosen. */
  call: RoleCall | null;
  /** Sends a message (typed, or a chip). */
  onSend: (text: string) => void;
  /** Takes back the planner's latest change to the plan; null when there is none to take back. */
  onUndo: (() => void) | null;
}

/** The mentor's typing dots, inside a mentor message. */
function Typing() {
  return (
    <div className="typing" aria-label="Mentor is typing">
      <i></i>
      <i></i>
      <i></i>
    </div>
  );
}

/** One mentor message: paragraphs with **key words** drawn as <mark>. */
function MentorMessage({ text }: { text: string | null }) {
  return (
    <div className="m rise">
      <div className="who">
        <i></i>Mentor
      </div>
      {text === null ? (
        <Typing />
      ) : (
        paragraphs(text).map((paragraph, index) => (
          <p key={index}>{starSegments(paragraph).map((s, i) => (s.marked ? <mark key={i}>{s.text}</mark> : s.text))}</p>
        ))
      )}
    </div>
  );
}

/** One item of the thread. */
function Item({ item }: { item: ThreadItem }) {
  if (item.kind === "u") return <div className="u rise">{item.text}</div>;
  if (item.kind === "note") return <div className="note">{item.text}</div>;
  return <MentorMessage text={item.kind === "typing" ? null : item.text} />;
}

/** True when the person asked macOS to reduce motion. */
function reduceMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The left column of the Plan screen. */
export function PlanChat(props: PlanChatProps) {
  const { items, pending, busy } = props;
  const [draft, setDraft] = useState("");
  const thread = useRef<HTMLDivElement>(null);
  const spoke = items.some((item) => item.kind === "u");

  // Keep the newest message in view, like the mockup's MutationObserver on the thread.
  useEffect(() => {
    const view = thread.current;
    view?.scrollTo({ top: view.scrollHeight, behavior: reduceMotion() ? "auto" : "smooth" });
  }, [items, pending?.text]);

  const send = () => {
    if (busy || !draft.trim()) return;
    props.onSend(draft);
    setDraft("");
  };

  // Enter sends; Shift+Enter makes a new line. Skip while an input method is composing text.
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };

  return (
    <div className="pchat">
      <p className="over steplab">
        Step 2 of 2 · Plan <span>{props.path}</span>
      </p>
      <div className="pthread" ref={thread}>
        <div className="chat" aria-live="polite">
          {/* The streaming answer joins the same list, with the id its final message will get,
              so it is not remounted (and its rise not replayed) when it finishes. */}
          {[...items, ...(pending ? [{ id: pending.id, kind: pending.text ? "m" : "typing", text: pending.text } as ThreadItem] : [])].map((item) => (
            <Item key={item.id} item={item} />
          ))}
          {props.onUndo && (
            <button className="pundo" onClick={props.onUndo} title="Go back to the plan as it was before this change">
              Undo this change
            </button>
          )}
        </div>
      </div>
      <div className="pdock">
        <div className={`sugg${props.suggestionsOn && props.suggestions.length ? " on" : ""}`}>
          {props.suggestions.map((suggestion) => (
            <button key={suggestion} onClick={() => props.onSend(suggestion)} disabled={busy} tabIndex={props.suggestionsOn ? 0 : -1}>
              {suggestion}
            </button>
          ))}
        </div>
        <div className="comp2">
          <textarea
            rows={2}
            value={draft}
            placeholder={spoke ? "Reply to the mentor…" : "Describe what you want to build…"}
            aria-label="Reply"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <CloudNote call={props.call} />
          <div className="crow">
            {/* Two toggles that act as one choice: exactly one of Build and Learn is on. */}
            <button
              className="tog"
              aria-pressed={props.mode === "build"}
              onClick={() => props.onMode("build")}
              title="Build: answers straight from your code, whole-line suggestions, Apply, and tasks that tick themselves when their tests pass."
            >
              <i></i>Build
            </button>
            <button
              className="tog"
              aria-pressed={props.mode === "learn"}
              onClick={() => props.onMode("learn")}
              title="Learn: step-by-step hints, no finished code for your task, and you tick tasks yourself."
            >
              <i></i>Learn
            </button>
            <button
              className="tog"
              aria-pressed={props.starterFiles}
              onClick={props.onToggleStarterFiles}
              title="On: Start coding creates the planned files with a small starting point. Off: you create every file yourself."
            >
              <i></i>Starter files
            </button>
            <button className="send" aria-label="Send" onClick={send} disabled={busy || !draft.trim()}>
              <Icon name="arrowUp" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
