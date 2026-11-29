/**
 * `keyboard` module: the Keyboard shortcuts part of the Settings page (⌘,): every shortcut in
 * the app, and a way to change the Code screen's own.
 *
 *   Code screen
 *   Run the tests                         ⌘U   [Change]
 *   Find in files                        ⇧⌘F   [Change] [Default]
 *   Everywhere and in the editor
 *   Go to definition            In the editor   F12 or ⌘-click
 *
 * "Change" waits for the next ⌘ key press (Esc cancels) and refuses keys that something else
 * already uses (shortcuts.ts `conflictFor`), saying what. Drawn like the page's other sections
 * (src/shell/settings.css), with the design's `kbd` and `.btn`.
 */
import { useEffect, useState } from "react";
import { comboFromEvent, formatCombo } from "./keys";
import { setRecordingShortcut } from "./recording";
import { CODE_ACTIONS, CodeAction, FIXED_SHORTCUTS, conflictFor } from "./shortcuts";
import type { ShortcutsHandle } from "./useShortcuts";
import "./keyboard.css";

/** Props for ShortcutsSection. */
export interface ShortcutsSectionProps {
  handle: ShortcutsHandle;
}

/** The Keyboard shortcuts section. */
export function ShortcutsSection({ handle }: ShortcutsSectionProps) {
  const [recording, setRecording] = useState<CodeAction | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useRecorder(recording, handle, setRecording, setProblem);

  return (
    <div className="setp">
      <section className="sets rise kb-set" style={{ "--i": 3 } as React.CSSProperties}>
        <p className="over">Keyboard shortcuts</p>
        <p className="set-about">The Code screen's shortcuts can be changed. Press Change, then the new keys with ⌘.</p>
        {CODE_ACTIONS.map((action) => (
          <div className="setrow" key={action.id}>
            <div className="grow">
              <b>{action.label}</b>
              {recording === action.id && <small>{problem ?? "Press the new shortcut, or Esc to keep the old one."}</small>}
            </div>
            <kbd>{formatCombo(handle.bindings[action.id])}</kbd>
            <button className="btn" onClick={() => { setProblem(null); setRecording(recording === action.id ? null : action.id); }}>
              {recording === action.id ? "Cancel" : "Change"}
            </button>
            {handle.isChanged(action.id) && <button className="btn" onClick={() => handle.reset(action.id)}>Default</button>}
          </div>
        ))}
        <p className="over kb-fixed">Everywhere and in the editor</p>
        {FIXED_SHORTCUTS.map((shortcut) => (
          <div className="setrow" key={shortcut.label}>
            <div className="grow">
              <b>{shortcut.label}</b>
              <small>{shortcut.where}</small>
            </div>
            <kbd>{shortcut.keys}</kbd>
          </div>
        ))}
      </section>
    </div>
  );
}

/**
 * While `recording` names an action, takes the next ⌘ key press as its new shortcut (or says
 * why not), and Esc cancels. Side effects: a window keydown listener; the shared recording flag.
 */
function useRecorder(recording: CodeAction | null, handle: ShortcutsHandle, setRecording: (action: CodeAction | null) => void, setProblem: (text: string | null) => void) {
  useEffect(() => {
    if (!recording) return;
    setRecordingShortcut(true);
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") return setRecording(null);
      const keys = comboFromEvent(event);
      if (!keys) return; // A modifier alone, or no ⌘ yet: keep waiting.
      const conflict = conflictFor(keys, recording, handle.bindings);
      if (conflict) return setProblem(conflict);
      handle.rebind(recording, keys);
      setRecording(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      setRecordingShortcut(false);
    };
  }, [recording, handle, setRecording, setProblem]);
}
