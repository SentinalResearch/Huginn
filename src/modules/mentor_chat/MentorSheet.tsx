/**
 * `mentor_chat` module: the Mentor panel docked on the right of the code (mockup:
 * `#mentor`, `.sheet.mentor`).
 *
 * A calm feed with the composer at the bottom; the mockup hides the header
 * (`.mentor .mh{display:none}`), so the panel is opened and closed from the Code screen's
 * header icon and ⌘J, and Esc in the composer calls `onClose`. The Code screen places it and
 * passes the props below; MentorFeed.tsx holds the behaviour.
 */
import type { CodeContext } from "../prompts";
import type { ModelSettingsHandle } from "../model_settings";
import type { ChecksState } from "../checks";
import type { Plan } from "../project_space";
import type { IdeaEdit, SavedFile } from "./ideas";
import type { FeedStorage } from "./useMentorFeed";
import { MentorFeed } from "./MentorFeed";

export type { IdeaEdit, SavedFile } from "./ideas";

/** The Mentor sheet's contract with the Code screen. */
export interface MentorSheetProps {
  open: boolean;
  /** Called on Esc while the composer is focused. */
  onClose: () => void;
  models: ModelSettingsHandle;
  /** The open file (and cursor line) to send with each question, or null. */
  getContext: () => CodeContext | null;
  /** Increases when the person asks to talk (⌘J, header icon, "Ask →"): focus the composer. */
  focusSignal: number;
  /**
   * Optional: a new `id` puts `text` in the question box (replacing what was there) for the
   * person to read, edit and send. It is never sent by itself. Used by "Ask the mentor" links.
   */
  draftSignal?: { text: string; id: number };
  /** What the mentor is doing ("Mentor writing…"), or null when idle. */
  onActivity?: (activity: string | null) => void;
  /**
   * A short note the mentor wants to show while closed, e.g. "New idea for line 8", for the
   * header's pip and fading toast; null when there is none.
   */
  onNote?: (note: string | null) => void;
  /** Test and problem results: shown as events in the feed, and sent when "Include terminal" is on. */
  checks?: ChecksState;
  /**
   * What the terminal showed lately (a run and its traceback), from the run_records module;
   * sent with questions when "Include terminal" is on. Missing: only test results are sent.
   */
  getTerminalOutput?: () => string;
  /** The plan: for "Milestone done" events and to keep advice on the current task. */
  plan?: Plan | null;
  /** The last saved file; a new save may produce an "Another way" idea. */
  lastSaved?: SavedFile | null;
  /** Scrolls the editor to a line in a file (the "load_habits · line 8" link). */
  onReveal?: (path: string, line: number) => void;
  /**
   * Applies a suggestion: replace `oldLines`, as they stand in `path` now, with `newText`. The
   * host finds them with `locateLines` (they may have moved since the save) and resolves false,
   * changing nothing, when they are no longer there. The person chose "Apply"; "I'll rewrite
   * it" never calls this.
   */
  onApply?: (edit: IdeaEdit) => Promise<boolean>;
  /** The project's files, relative to its folder, for "@" mentions. Without it, "@" lists nothing. */
  listFiles?: () => Promise<string[]>;
  /** Reads a project file by its relative path, to attach an "@" mention to the question. */
  readProjectFile?: (relativePath: string) => Promise<string>;
  /** Remembers the conversation between launches; without it, the feed starts empty each time. */
  feedStorage?: FeedStorage;
}

/**
 * The Mentor sheet. Stays mounted while closed (the `.on` class shows it), so the feed, a
 * streaming answer and "Another way" checks keep going. Side effects: see MentorFeed.
 */
export function MentorSheet(props: MentorSheetProps) {
  return (
    <aside className={`sheet mentor${props.open ? " on" : ""}`} aria-label="Mentor" aria-hidden={!props.open}>
      <MentorFeed {...props} />
    </aside>
  );
}
