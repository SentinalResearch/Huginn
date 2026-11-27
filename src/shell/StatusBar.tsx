/**
 * App shell: the slim bar along the bottom of the editor, like Xcode's.
 *
 * Left: git branch, the ghost-text help level (Line / Hint / Off), and the last message.
 * Right: the file's language, the cursor position, and the Mentor and Focus toggles.
 */
import type { HelpLevel } from "../modules/model_settings";

export interface StatusBarProps {
  branch: string | null;
  helpLevel: HelpLevel;
  onHelpLevel: (level: HelpLevel) => void;
  /** Language of the file in front, for example "Python". Empty when no file is open. */
  language: string;
  line: number;
  column: number;
  focus: boolean;
  onFocus: (on: boolean) => void;
  /** Whether the Mentor panel is showing. */
  mentorOpen: boolean;
  onMentor: (open: boolean) => void;
  /** A short message, such as "Saved main.py" or an error. */
  message: string;
}

/** The help level buttons, in order. */
const LEVELS: { level: HelpLevel; label: string }[] = [
  { level: "line", label: "Line" },
  { level: "hint", label: "Hint" },
  { level: "off", label: "Off" },
];

export function StatusBar(props: StatusBarProps) {
  return (
    <footer className="status">
      {props.branch && <span className="hide-narrow">⎇ {props.branch}</span>}
      <span>Help</span>
      <div className="seg" role="radiogroup" aria-label="Ghost text help level">
        {LEVELS.map(({ level, label }) => (
          <button
            key={level}
            role="radio"
            aria-checked={props.helpLevel === level}
            className={props.helpLevel === level ? "on" : ""}
            onClick={() => props.onHelpLevel(level)}
          >
            {label}
          </button>
        ))}
      </div>
      <span className="status-message">{props.message}</span>
      <span className="r">
        {props.language && <span className="hide-narrow">{props.language}</span>}
        {props.language && <span className="hide-narrow">Ln {props.line}, Col {props.column}</span>}
        <button className="tog" aria-pressed={props.mentorOpen} onClick={() => props.onMentor(!props.mentorOpen)} title="Mentor (⌘K)">
          <i />
          Mentor
        </button>
        <button className="tog" aria-pressed={props.focus} onClick={() => props.onFocus(!props.focus)} title="Focus mode (⌘.)">
          <i />
          Focus
        </button>
      </span>
    </footer>
  );
}
