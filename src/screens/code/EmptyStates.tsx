/**
 * Code screen: the two calm empty states the mockup does not draw.
 *
 * - No project open: a short note and a way back to Start.
 * - A project with no file open yet: how to find one.
 *
 * Styles in codeScreen.css, using the design tokens.
 */
import { TitleText } from "../../modules/ui_kit";

/** Shown instead of the editor when no project is open. */
export function NoProject({ onStart }: { onStart: () => void }) {
  return (
    <div className="cs-empty">
      <h1><TitleText text="No project open" /></h1>
      <p>Open a project, or start a new one, and its code will be here.</p>
      <button className="btn pri" onClick={onStart}>
        Go to Start
      </button>
    </div>
  );
}

/** Shown in the editor area while no file is open. */
export function NoFile() {
  return (
    <div className="cs-nofile">
      <b>No file open</b>
      <span>
        Press <kbd>⌘P</kbd> to find a file, or <kbd>⌘B</kbd> to browse the project.
      </span>
    </div>
  );
}
