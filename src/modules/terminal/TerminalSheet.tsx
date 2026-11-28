/**
 * `terminal` module: the Terminal panel docked under the code (mockup: `.sheet.term`), with
 * Terminal, Tests and Problems tabs.
 *
 * FOUNDATION CONTRACT (props) with a PLACEHOLDER body. The Terminal/Checks agent builds the
 * real panel from docs/design/mentor-editor.html (`#term`); the Code screen places it.
 */
import type { ChecksState } from "../checks";
import { TerminalCommand, TerminalPanel } from "./TerminalPanel";

export interface TerminalSheetProps {
  /** Folder the shell starts in. */
  cwd: string;
  theme: "light" | "dark";
  /** Whether the panel is showing (the shell keeps running while hidden). */
  open: boolean;
  onClose: () => void;
  /** The latest command to type into the shell (Run file, Stop). */
  command: TerminalCommand | null;
  /** Test and problem results for the Tests and Problems tabs. */
  checks: ChecksState;
  /** "Ask →" on the "Mentor read this run" line: opens the Mentor about this run. */
  onAskMentor: () => void;
}

export function TerminalSheet({ cwd, theme, open, command }: TerminalSheetProps) {
  return (
    <section className={`sheet term${open ? " on" : ""}`} aria-label="Terminal">
      <div className="tpane on" style={{ display: "block", height: "100%" }}>
        <TerminalPanel cwd={cwd} theme={theme} command={command} />
      </div>
    </section>
  );
}
