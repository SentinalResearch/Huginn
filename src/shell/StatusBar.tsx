/**
 * App shell: the bar along the bottom of the editor.
 *
 * Holds the ghost-text help level (Full line / Hint / Off), the file's language, the cursor
 * position, and the Mentor and Focus toggles, as in the Calm editor mockup.
 */
import type { HelpLevel } from "../modules/model_settings";

export interface StatusBarProps {
  helpLevel: HelpLevel;
  onHelpLevel: (level: HelpLevel) => void;
  /** Language of the file in front, for example "Python". Empty when no file is open. */
  language: string;
  line: number;
  column: number;
  focus: boolean;
  onFocus: (on: boolean) => void;
  /** Whether the Mentor chat panel is showing. */
  mentorOpen: boolean;
  onMentor: (open: boolean) => void;
  /** A short message, such as "Saved main.py" or an error. */
  message: string;
}

/** The help level buttons, in order. */
const LEVELS: { level: HelpLevel; label: string }[] = [
  { level: "line", label: "Full line" },
  { level: "hint", label: "Hint" },
  { level: "off", label: "Off" },
];

export function StatusBar(props: StatusBarProps) {
  return (
    <footer className="status">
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
      {props.language && <span className="language">{props.language}</span>}
      <span className="status-message">{props.message}</span>
      <span className="r">
        {props.language && <span className="cursor-pos">Ln {props.line}, Col {props.column}</span>}
        <button className="toggle" aria-pressed={props.mentorOpen} onClick={() => props.onMentor(!props.mentorOpen)} title="Mentor chat (⌘K)">
          <i />
          Mentor
        </button>
        <button className="toggle" aria-pressed={props.focus} onClick={() => props.onFocus(!props.focus)}>
          <i />
          Focus
        </button>
      </span>
    </footer>
  );
}
