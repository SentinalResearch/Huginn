/**
 * Code screen: its parts of the header. Only what you reach for while coding; the panels, branch,
 * task and quiet facts are in the footer (StatusFooter.tsx):
 *
 *   [ habits.py › streak ⌘P ]   [ ▶ Run | ⚗ 4/5 • ]  (Mentor •)
 *                                                      └ "New idea for line 8" (a note that fades)
 *
 * Drawn into the header's slots (src/shell/Header.tsx) with React portals, so the header stays
 * free of code-screen logic. The slots exist once the header has mounted, so they are looked up
 * in an effect. Nothing is drawn while the screen is hidden.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { HEADER_CODE_SLOT, HEADER_PLACE_SLOT } from "../../shell/Header";
import type { TestRun } from "../../modules/checks";
import type { MentorNoteState } from "./useMentorNote";
import { Icon } from "../../modules/ui_kit";

/** What the header controls show and do. */
export interface HeaderControlsProps {
  active: boolean;
  /** The file in front and the function around the cursor, or null with no file open. */
  place: { file: string; symbol: string | null } | null;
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
  onToggleMentor: () => void;
  /** What the mentor is doing ("Mentor writing…"), for the icon's tooltip. */
  mentorActivity: string | null;
  note: MentorNoteState;
}

/** The header elements the screen draws into, once the header is on the page. */
type Slots = Record<"place" | "right", HTMLElement | null>;

/** The place in the code and the buttons, each portalled into its header slot. */
export function HeaderControls(props: HeaderControlsProps) {
  const [slots, setSlots] = useState<Slots | null>(null);
  useEffect(() => {
    const byId = (id: string) => document.getElementById(id);
    setSlots({ place: byId(HEADER_PLACE_SLOT), right: byId(HEADER_CODE_SLOT) });
  }, [props.active]);

  if (!props.active || !slots) return null;
  return (
    <>
      {slots.place && props.place && createPortal(<Place {...props.place} />, slots.place)}
      {slots.right && createPortal(<Buttons {...props} />, slots.right)}
    </>
  );
}

/** "habits.py › streak" in the search box. */
function Place({ file, symbol }: { file: string; symbol: string | null }) {
  return (
    <>
      <b>{file}</b>
      {symbol && ` › ${symbol}`}
    </>
  );
}

/** Run and tests, then the Mentor. */
function Buttons(props: HeaderControlsProps) {
  return (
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
      <MentorButton {...props} />
    </>
  );
}

/** "4/5 •": passed of total, with a red dot when any fail. */
function TestsButton({ tests, testsRunning, onShowTests }: HeaderControlsProps) {
  const total = tests ? tests.passed + tests.failed : 0;
  const title = testsRunning ? "Tests running…" : `Tests: ${tests?.passed ?? 0} passed, ${tests?.failed ?? 0} failed`;
  return (
    <button className="rg tst" id="tst" title={title} onClick={onShowTests}>
      <Icon name="flask" />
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
