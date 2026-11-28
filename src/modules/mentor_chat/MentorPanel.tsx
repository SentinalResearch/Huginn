/**
 * `mentor_chat` module: the older name for the Mentor panel, kept so existing imports compile.
 *
 * It shows the same calm feed as MentorSheet (MentorFeed.tsx), always open and without the
 * sheet around it. New code should use MentorSheet; nothing in the app uses this today.
 */
import type { ModelSettingsHandle } from "../model_settings";
import type { CodeContext } from "../prompts";
import { MentorFeed } from "./MentorFeed";

/** Props of the older panel: a subset of MentorSheetProps. */
export interface MentorPanelProps {
  models: ModelSettingsHandle;
  /** Returns the open file to send with each question, or null when none is open. */
  getContext: () => CodeContext | null;
  /** Increases when the person asks to talk; the panel then focuses its input. */
  focusSignal: number;
  /** Told what the panel is doing ("Mentor writing…"), or null when idle. */
  onActivity?: (activity: string | null) => void;
}

/** Does nothing: this panel has no close action of its own. */
function noClose() {}

/**
 * The Mentor feed, always open, inside a plain `.mentor` section. Side effects: see MentorFeed.
 */
export function MentorPanel(props: MentorPanelProps) {
  return (
    <section className="mentor mentor-panel" aria-label="Mentor">
      <MentorFeed {...props} open onClose={noClose} />
    </section>
  );
}
