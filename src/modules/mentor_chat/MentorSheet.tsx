/**
 * `mentor_chat` module: the Mentor panel docked on the right of the code (mockup: `.sheet.mentor`).
 *
 * FOUNDATION CONTRACT (props) with a PLACEHOLDER body that reuses the existing MentorPanel.
 * The Mentor agent rebuilds it as the mockup's calm feed (`#mentor`); the Code screen places it.
 */
import type { CodeContext } from "../prompts";
import type { ModelSettingsHandle } from "../model_settings";
import { MentorPanel } from "./MentorPanel";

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
}

export function MentorSheet({ open, models, getContext, focusSignal, onActivity }: MentorSheetProps) {
  return (
    <aside className={`sheet mentor${open ? " on" : ""}`} aria-label="Mentor">
      <MentorPanel models={models} getContext={getContext} focusSignal={focusSignal} onActivity={onActivity} />
    </aside>
  );
}
