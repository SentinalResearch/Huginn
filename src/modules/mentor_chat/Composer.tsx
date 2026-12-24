/**
 * `mentor_chat` module: the Mentor panel's composer (mockup `#mentor .mf .comp2`).
 *
 * A textarea (Enter sends, Shift+Enter adds a line, Esc closes the panel), the "Include
 * terminal" toggle, a small Hint action, the `.mstat` status ("watching habits.py", or the
 * answer's phase while the mentor works), Stop while streaming, and the send arrow.
 * Typing "@" lists project files to attach; a leading "/" lists commands (useTokenMenu.ts).
 * Display and input only; MentorFeed.tsx owns what happens.
 */
import { CloudNote, type RoleCall } from "../model_settings";
import { KeyboardEvent, RefObject } from "react";
import { useTokenMenu } from "./useTokenMenu";
import { FileIcon, Icon } from "../ui_kit";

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
  /** The Mentor's model, to say when questions leave this Mac; null when none is chosen. */
  call: RoleCall | null;
  /** Project files (relative paths) offered after "@". */
  files: string[];
}

/**
 * The composer row under the feed. Side effects: none of its own (calls the callbacks).
 */
export function Composer(props: ComposerProps) {
  const { inputRef, draft, onDraft, onSend, onHint, onStop, onClose, includeTerminal, onIncludeTerminal, status, busy, streaming, ready } = props;
  const menu = useTokenMenu(props.files, inputRef, onDraft);

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // The pop-up gets ↑ ↓ Enter Tab Esc first while it is open.
    if (menu.onKeyDown(event)) return;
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
      {menu.rows.length > 0 && (
        <ul className="cmenu" role="listbox" aria-label={menu.kind === "@" ? "Files" : "Commands"}>
          {menu.rows.map((row, i) => (
            <li
              key={row.value}
              role="option"
              aria-selected={i === menu.selected}
              className={i === menu.selected ? "sel" : ""}
              onMouseEnter={() => menu.setSelected(i)}
              // mousedown, not click, so the textarea keeps the caret.
              onMouseDown={(event) => {
                event.preventDefault();
                menu.pick(i);
              }}
            >
              {menu.kind === "@" ? <FileIcon name={row.value} /> : <span className="fi">/</span>}
              <span className="nm">{row.value}</span>
              {row.hint && <small>{row.hint}</small>}
            </li>
          ))}
        </ul>
      )}
      <div className="comp2">
        <textarea
          ref={inputRef}
          rows={2}
          value={draft}
          onChange={(event) => {
            onDraft(event.target.value);
            menu.update(event.target.value, event.target.selectionStart);
          }}
          onSelect={(event) => menu.update(event.currentTarget.value, event.currentTarget.selectionStart)}
          onKeyDown={onKeyDown}
          placeholder={ready ? "Ask about your code…  @ a file, / a command" : "Choose a Mentor model in Models to ask…"}
          aria-label="Ask the mentor"
          style={{ minHeight: 52 }}
          disabled={!ready}
        />
        <CloudNote call={props.call} />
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
            <Icon name="arrowUp" />
          </button>
        </div>
      </div>
    </div>
  );
}
