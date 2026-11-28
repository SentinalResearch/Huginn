/**
 * `mentor_chat` module: the Mentor panel docked on the right of the code (mockup: `.sheet.mentor`).
 *
 * FOUNDATION CONTRACT (props) with a PLACEHOLDER body that reuses the existing MentorPanel.
 * The Mentor agent rebuilds it as the mockup's calm feed (`#mentor`); the Code screen places it.
 */
import type { CodeContext } from "../prompts";
import type { ModelSettingsHandle } from "../model_settings";
import type { ChecksState } from "../checks";
import type { Plan } from "../project_space";
import { MentorPanel } from "./MentorPanel";

/** A file the person just saved, for the mentor's proactive "another way" ideas. */
export interface SavedFile {
  /** Absolute path. */
  path: string;
  text: string;
  /** Date.now() when saved; a new value means a new save. */
  at: number;
}

export interface MentorSheetProps {
  open: boolean;
  onClose: () => void;
  models: ModelSettingsHandle;
  /** The open file (and cursor line) to send with each question, or null. */
  getContext: () => CodeContext | null;
  /** Increases when the person asks to talk (⌘J, header icon, "Ask →"): focus the composer. */
  focusSignal: number;
  /** What the mentor is doing ("Mentor writing…"), or null when idle. */
  onActivity?: (activity: string | null) => void;
  /**
   * A short note the mentor wants to show while closed, e.g. "New idea for line 8", for the
   * header's pip and fading toast; null when there is none.
   */
  onNote?: (note: string | null) => void;
  /** Test and problem results: shown as events in the feed, and sent when "Include terminal" is on. */
  checks?: ChecksState;
  /** The plan: for "Milestone done" events and to keep advice on the current task. */
  plan?: Plan | null;
  /** The last saved file; a new save may produce an "Another way" idea. */
  lastSaved?: SavedFile | null;
  /** Scrolls the editor to a line in a file (the "load_habits · line 8" link). */
  onReveal?: (path: string, line: number) => void;
  /**
   * Applies a suggestion: replace the lines `fromLine`..`toLine` (1-based, inclusive) of `path`
   * with `newText`. The person chose "Apply"; "I'll rewrite it" never calls this.
   */
  onApply?: (path: string, fromLine: number, toLine: number, newText: string) => void;
}

export function MentorSheet({ open, models, getContext, focusSignal, onActivity }: MentorSheetProps) {
  return (
    <aside className={`sheet mentor${open ? " on" : ""}`} aria-label="Mentor">
      <MentorPanel models={models} getContext={getContext} focusSignal={focusSignal} onActivity={onActivity} />
    </aside>
  );
}
