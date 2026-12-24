/**
 * Code screen: its parts of the header, which is the screen's only bar (there is no footer, so
 * the code gets that room):
 *
 *   ⎇ main ·3   [ habits.py › streak ⌘P ]   [ ▶ Run | ⚗ 4/5 • ] | (Files) (Terminal) (Mentor •) (Just the code)
 *                                                                      └ "New idea for line 8" (a note that fades)
 *
 * Drawn into the header's slots (src/shell/Header.tsx) with React portals, so the header stays
 * free of code-screen logic. The slots exist once the header has mounted, so they are looked up
 * in an effect. Nothing is drawn while the screen is hidden.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { HEADER_CODE_SLOT, HEADER_GIT_SLOT, HEADER_PLACE_SLOT } from "../../shell/Header";
import type { TestRun } from "../../modules/checks";
import type { MentorNoteState } from "./useMentorNote";
import type { PanelName, Panels } from "./usePanels";
import { Icon } from "../../modules/ui_kit";

/** What the header controls show and do. */
export interface HeaderControlsProps {
  active: boolean;
  /** The git branch, or null without one; how many files changed; commits not pushed yet. */
  branch: string | null;
  changed: number;
  ahead: number;
  /** Opens the Commit page. */
  onCommit: () => void;
  /** The file in front and the function around the cursor, or null with no file open. */
  place: { file: string; symbol: string | null } | null;
  /** Which panels are open, and the buttons that open and close them. */
  panels: Panels;
  onTogglePanel: (name: PanelName) => void;
  /** Closes every panel, or brings them back ("Just the code"). */
  onToggleFocus: () => void;
  /** File name for the Run button's tooltip, or null when the file in front can't be run. */
  runName: string | null;
  onRun: () => void;
  /** The latest test run, or null before the first: then the tests half is hidden. */
  tests: TestRun | null;
  /** True while tests run: the count shows "…". */
  testsRunning: boolean;
  /** Opens the terminal at its test results. */
  onShowTests: () => void;
  /** What the mentor is doing ("Mentor writing…"), for the icon's tooltip. */
  mentorActivity: string | null;
  note: MentorNoteState;
}

/** The header elements the screen draws into, once the header is on the page. */
type Slots = Record<"git" | "place" | "right", HTMLElement | null>;

/** The branch, the place in the code, and the buttons, each portalled into its header slot. */
export function HeaderControls(props: HeaderControlsProps) {
  const [slots, setSlots] = useState<Slots | null>(null);
  useEffect(() => {
    const byId = (id: string) => document.getElementById(id);
    setSlots({ git: byId(HEADER_GIT_SLOT), place: byId(HEADER_PLACE_SLOT), right: byId(HEADER_CODE_SLOT) });
  }, [props.active]);

  if (!props.active || !slots) return null;
  return (
    <>
      {slots.git && props.branch && createPortal(<BranchButton {...props} branch={props.branch} />, slots.git)}
      {slots.place && props.place && createPortal(<Place {...props.place} />, slots.place)}
      {slots.right && createPortal(<Buttons {...props} />, slots.right)}
    </>
  );
}

/** "⎇ main ·3 ↑1": the branch, changed files and commits not pushed. Opens the Commit page. */
function BranchButton({ branch, changed, ahead, onCommit }: HeaderControlsProps & { branch: string }) {
  const files = changed === 0 ? "nothing to commit" : `${changed} changed file${changed === 1 ? "" : "s"}, commit…`;
  return (
    <button className="branch" id="hBranch" title={`On branch ${branch}: ${files}${ahead ? ` · ${ahead} not pushed` : ""}`} onClick={onCommit}>
      <Icon name="branch" />
      <span className="bname">{branch}</span>
      {changed > 0 && <em>{changed}</em>}
      {ahead > 0 && <span>↑{ahead}</span>}
    </button>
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

/** Run and tests, then one button per panel, then "Just the code". */
function Buttons(props: HeaderControlsProps) {
  const { panels, onTogglePanel } = props;
  const failed = props.tests?.failed ?? 0;
  const anyOpen = panels.files || panels.terminal || panels.mentor;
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
      <span className="hsep" />
      <div className="hpanels" role="group" aria-label="Panels">
        <button className={`ibtn${panels.files ? " on" : ""}`} id="tFiles" title="Files (⌘B)" aria-label="Files" aria-pressed={panels.files}
          onClick={() => onTogglePanel("files")}>
          <Icon name="panelLeft" />
        </button>
        <button className={`ibtn${panels.terminal ? " on" : ""}`} id="tTerm" title={failed ? `Terminal (⌘\`), ${failed} failed` : "Terminal (⌘`)"}
          aria-label="Terminal" aria-pressed={panels.terminal} onClick={() => onTogglePanel("terminal")}>
          <Icon name="panelBottom" />
        </button>
        <MentorButton {...props} />
        <button className="ibtn" id="tFocus" title={anyOpen ? "Just the code (⇧⌘B)" : "Bring the panels back (⇧⌘B)"} aria-label="Just the code"
          aria-pressed={!anyOpen} onClick={props.onToggleFocus}>
          <Icon name="focus" />
        </button>
      </div>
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
function MentorButton({ panels, mentorActivity, onTogglePanel, note }: HeaderControlsProps) {
  const mentorOpen = panels.mentor;
  const onToggleMentor = () => onTogglePanel("mentor");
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
