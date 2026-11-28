/**
 * Code screen: the mentor's quiet signals while its panel is closed.
 *
 * When the Mentor has something to say (MentorSheet's `onNote`, e.g. "New idea for line 8"),
 * the header shows a blue pip on the Mentor icon and a dark note under it that fades away; then
 * a small pill (`#nudge`) stays at the top right of the code until the person looks. Timings
 * follow the mockup's script (`route()` for `code`): the note shows for 4 s, the pip for 10 s.
 * Opening the Mentor clears everything, as the mockup's `toggle('mentor')` does.
 */
import { useCallback, useEffect, useRef, useState } from "react";

/** How long the fading note stays (mockup: shown at 2.6 s, hidden at 6.6 s). */
const TOAST_MS = 4000;
/** How long the pip stays (mockup: shown at 2.6 s, hidden at 12.6 s). */
const PIP_MS = 10000;

/** What the header and the code area draw. */
export interface MentorNoteState {
  /** The note text, or null when there is none. */
  note: string | null;
  /** The fading note under the Mentor icon (`.mtoast.on`). */
  toast: boolean;
  /** The blue dot on the Mentor icon (`.pip.on`). */
  pip: boolean;
  /** The quiet pill at the top right of the code (`.nudge.on`), after the note fades. */
  nudge: boolean;
  /** Pass to MentorSheet's `onNote`. */
  onNote: (note: string | null) => void;
  /** Hides all three, e.g. when the person opens the Mentor. */
  dismiss: () => void;
}

/**
 * Tracks the mentor's note and its timed signals. `mentorOpen` stops them from showing while
 * the panel is already open. Side effect: timers, cleared on each new note and on unmount.
 */
export function useMentorNote(mentorOpen: boolean): MentorNoteState {
  const [note, setNote] = useState<string | null>(null);
  const [toast, setToast] = useState(false);
  const [pip, setPip] = useState(false);
  const [nudge, setNudge] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // onNote is handed to the Mentor once; it reads whether the panel is open through this ref.
  const mentorOpenRef = useRef(mentorOpen);
  mentorOpenRef.current = mentorOpen;

  const dismiss = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setToast(false);
    setPip(false);
    setNudge(false);
  }, []);

  const onNote = useCallback(
    (next: string | null) => {
      dismiss();
      setNote(next);
      if (!next || mentorOpenRef.current) return;
      setToast(true);
      setPip(true);
      timers.current.push(
        setTimeout(() => {
          setToast(false);
          setNudge(true);
        }, TOAST_MS),
        setTimeout(() => setPip(false), PIP_MS),
      );
    },
    [dismiss],
  );

  // Opening the Mentor answers the note.
  useEffect(() => {
    if (mentorOpen) dismiss();
  }, [mentorOpen, dismiss]);

  useEffect(() => dismiss, [dismiss]);

  return { note, toast, pip, nudge, onNote, dismiss };
}
