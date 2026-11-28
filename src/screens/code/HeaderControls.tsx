/**
 * Code screen: its controls in the header's right side (mockup `#rungrp`, `.hsep`, `.mwrap`):
 *
 *   [ ▶ Run | ⚗ 4/5 • ]  |  (Mentor icon • )
 *                              └ "New idea for line 8"   (a dark note that fades)
 *
 * Drawn into the header's slot (`HEADER_CODE_SLOT`, from src/shell/Header.tsx) with a React
 * portal, so the header stays free of code-screen logic. The slot exists once the header has
 * mounted, so it is looked up in an effect. Nothing is drawn while the screen is hidden.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { HEADER_CODE_SLOT } from "../../shell/Header";
import type { TestRun } from "../../modules/checks";
import type { MentorNoteState } from "./useMentorNote";

/** What the header controls show and do. */
export interface HeaderControlsProps {
  active: boolean;
  /** File name for the Run button's tooltip, or null when the file in front can't be run. */
  runName: string | null;
  onRun: () => void;
  /** The latest test run, or null before the first: then the tests half is hidden. */
  tests: TestRun | null;
  /** True while tests run: the count shows "…". */
  testsRunning: boolean;
  /** Opens the terminal at its test results. */
  onShowTests: () => void;
  mentorOpen: boolean;
  /** What the mentor is doing ("Mentor writing…"), for the icon's tooltip. */
  mentorActivity: string | null;
  onToggleMentor: () => void;
  note: MentorNoteState;
}

/** The header's Run, tests and Mentor controls, portalled into the header. */
export function HeaderControls(props: HeaderControlsProps) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSlot(document.getElementById(HEADER_CODE_SLOT));
  }, [props.active]);

  if (!props.active || !slot) return null;
  return createPortal(
    <>
      <div className="rungrp" id="rungrp">
        <button className="rg run" id="hRun" title={props.runName ? `Run ${props.runName} (⌘R)` : "Open a Python file to run it"}
          disabled={!props.runName} onClick={props.onRun}>
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M5.5 4v8l6-4z" />
          </svg>
          Run
        </button>
        {(props.tests || props.testsRunning) && <TestsButton {...props} />}
      </div>
      <span className="hsep" />
      <MentorButton {...props} />
    </>,
    slot,
  );
}

/** "4/5 •": passed of total, with a red dot when any fail. */
function TestsButton({ tests, testsRunning, onShowTests }: HeaderControlsProps) {
  const total = tests ? tests.passed + tests.failed : 0;
  const title = testsRunning ? "Tests running…" : `Tests: ${tests?.passed ?? 0} passed, ${tests?.failed ?? 0} failed`;
  return (
    <button className="rg tst" id="tst" title={title} onClick={onShowTests}>
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d="M6 2.5h4M6.5 2.5v4L3.5 12a1 1 0 0 0 .9 1.5h7.2a1 1 0 0 0 .9-1.5L9.5 6.5v-4" />
      </svg>
      {testsRunning ? "…" : `${tests?.passed ?? 0}/${total}`}
      {!testsRunning && (tests?.failed ?? 0) > 0 && <i aria-label="some tests fail" />}
    </button>
  );
}

/** The Mentor icon with its pip, and the fading note under it. */
function MentorButton({ mentorOpen, mentorActivity, onToggleMentor, note }: HeaderControlsProps) {
  return (
    <div className="mwrap">
      <button className={`ibtn mic${mentorOpen ? " on" : ""}`} id="tMentor" title={mentorActivity ?? "Mentor (⌘J)"} aria-label="Mentor"
        aria-pressed={mentorOpen} onClick={onToggleMentor}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5a1.5 1.5 0 0 1-1.5 1.5H7l-3 2.5V11h.5" />
          <path d="M8 5.2l.5 1.3 1.3.5-1.3.5L8 8.8l-.5-1.3-1.3-.5 1.3-.5z" className="spk" />
        </svg>
        <span className={`pip${note.pip ? " on" : ""}`} id="pip" />
      </button>
      <button className={`mtoast${note.toast ? " on" : ""}`} id="mtoast" tabIndex={note.toast ? 0 : -1} aria-hidden={!note.toast}
        onClick={onToggleMentor}>
        {note.note}
      </button>
    </div>
  );
}
