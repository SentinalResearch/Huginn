/**
 * `mentor_chat` module: the Mentor panel's composer (mockup `#mentor .mf .comp2`).
 *
 * A textarea (Enter sends, Shift+Enter adds a line, Esc closes the panel), the "Include
 * terminal" toggle, a small Hint action, the `.mstat` status ("watching habits.py", or the
 * answer's phase while the mentor works), Stop while streaming, and the send arrow.
 * Display and input only; MentorFeed.tsx owns what happens.
 */
import { KeyboardEvent, RefObject } from "react";

/** What the composer shows and reports. */
export interface ComposerProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  onDraft: (text: string) => void;
  /** Sends the draft. */
  onSend: () => void;
  /** Asks for a hint (about the draft, if one is typed). */
  onHint: () => void;
  /** Stops the answer that is streaming. */
  onStop: () => void;
  /** Esc in the textarea. */
  onClose: () => void;
  includeTerminal: boolean;
  onIncludeTerminal: (on: boolean) => void;
  /** "watching habits.py", "thinking…", "writing…". */
  status: string;
  /** True while the mentor is working: the status dot turns blue and Send waits. */
  busy: boolean;
  /** True while an answer streams, so Stop shows. */
  streaming: boolean;
  /** False when no Mentor model is chosen: the composer says so and sends nothing. */
  ready: boolean;
}

/**
 * The composer row under the feed. Side effects: none of its own (calls the callbacks).
 */
export function Composer(props: ComposerProps) {
  const { inputRef, draft, onDraft, onSend, onHint, onStop, onClose, includeTerminal, onIncludeTerminal, status, busy, streaming, ready } = props;

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      // isComposing: Enter that confirms an input-method word (e.g. Japanese) must not send.
      event.preventDefault();
      onSend();
    }
  }

  return (
    <div className="mf">
      <div className="comp2">
        <textarea
          ref={inputRef}
          rows={2}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={ready ? "Ask about your code…" : "Choose a Mentor model in Models to ask…"}
          aria-label="Ask the mentor"
          style={{ minHeight: 52 }}
          disabled={!ready}
        />
        <div className="crow">
          <button className="tog" aria-pressed={includeTerminal} onClick={() => onIncludeTerminal(!includeTerminal)} title="Send the latest test failures and problems with your question">
            <i />
            Include terminal
          </button>
          <button className="mact" onClick={onHint} disabled={!ready || busy} title="A hint, one step at a time">
            Hint
          </button>
          <span className={busy ? "mstat busy" : "mstat"} aria-live="polite">
            <i />
            {status}
          </span>
          {streaming && (
            <button className="mact" onClick={onStop}>
              Stop
            </button>
          )}
          <button className="send" aria-label="Send" onClick={onSend} disabled={!ready || busy || !draft.trim()}>
            <svg viewBox="0 0 16 16" aria-hidden>
              <path d="M8 13V3M4 7l4-4 4 4" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
