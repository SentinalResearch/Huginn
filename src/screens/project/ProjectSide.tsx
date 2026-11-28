/**
 * Project screen: the side column (`.pjside`): Notes (editable, saved into plan.notes),
 * "Learned so far" chips, and Activity. Display and one text field; saving goes through `onNotes`.
 */
import { useEffect, useState } from "react";
import type { ActivityItem, LearnedChip } from "./projectText";

/** Props for ProjectSide. */
export interface ProjectSideProps {
  notes: string;
  /** Saves new notes (called when the field loses focus, if the text changed). */
  onNotes: (notes: string) => void;
  learned: LearnedChip[];
  activity: ActivityItem[];
}

/** Notes, learned chips and activity, in the mockup's order. */
export function ProjectSide({ notes, onNotes, learned, activity }: ProjectSideProps) {
  return (
    <div className="pjside">
      <div className="sect rise" style={{ "--i": 6 } as React.CSSProperties}>
        <p className="over">Notes</p>
        <NotesField notes={notes} onNotes={onNotes} />
      </div>
      <div className="sect rise" style={{ "--i": 7 } as React.CSSProperties}>
        <p className="over">Learned so far</p>
        {learned.length === 0 ? (
          <p className="pj-quiet pj-pad">Concepts show here as you finish tasks.</p>
        ) : (
          <div className="chips">
            {learned.map((chip) => (
              <span key={chip.concept} className={chip.isNew ? "new" : undefined}>{chip.concept}</span>
            ))}
          </div>
        )}
      </div>
      <div className="sect rise" style={{ "--i": 8 } as React.CSSProperties}>
        <p className="over">Activity</p>
        {activity.length === 0 ? (
          <p className="pj-quiet pj-pad">Finished milestones show here.</p>
        ) : (
          <ol className="act">
            {activity.map((item) => (
              <li key={item.text}><i />{item.text}<small>{item.when}</small></li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/** The notes as a borderless text field in the `.notes` style; saves on blur. */
function NotesField({ notes, onNotes }: { notes: string; onNotes: (notes: string) => void }) {
  const [text, setText] = useState(notes);
  // Take the saved notes when they change from outside (another project, a reload).
  useEffect(() => setText(notes), [notes]);
  // Grow with the text instead of scrolling inside a small box.
  const rows = Math.max(3, text.split("\n").length + 1);
  return (
    <textarea
      className="notes pj-notes"
      rows={rows}
      value={text}
      placeholder="Anything to remember: a decision, a question for later…"
      aria-label="Notes"
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        if (text !== notes) onNotes(text);
      }}
    />
  );
}
