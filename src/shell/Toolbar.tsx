/**
 * App shell: the toolbar across the top of the window, laid out like Xcode's.
 *
 *   [traffic lights] ▶ ■  project  ⎇ branch   [ project › Python | activity   ⌘K ]   ● coder ● mentor
 *
 * The window has no native title bar (`titleBarStyle: "Overlay"` in tauri.conf.json): macOS
 * draws the traffic lights over the left of this bar, and dragging empty parts moves the window.
 * The middle "activity view" says what's happening (Ready, Mentor writing…), and clicking it
 * opens the Mentor's question box, like ⌘K.
 */

/** One model shown on the right. */
export interface ModelBadge {
  label: string;
  /** ready: green dot. busy: blue pulsing dot. missing: grey dot. */
  state: "ready" | "busy" | "missing";
}

export interface ToolbarProps {
  /** Project name, or a screen name such as "Welcome". */
  title: string;
  branch: string | null;
  /** Shown in the activity view after the project, e.g. "Python". */
  context: string;
  /** What's happening now, or null for "Ready". */
  activity: string | null;
  models: ModelBadge[];
  canRun: boolean;
  onRun: () => void;
  onStop: () => void;
  onAsk: () => void;
  onOpenModels: () => void;
}

/** CSS class for each badge state. */
const DOT: Record<ModelBadge["state"], string> = { ready: "dot", busy: "dot think", missing: "dot idle" };

export function Toolbar(props: ToolbarProps) {
  return (
    // data-tauri-drag-region on the bar and its plain text lets those parts move the window.
    <header className="bar" data-tauri-drag-region>
      <button className="tbtn" title="Run file" aria-label="Run file" disabled={!props.canRun} onClick={props.onRun}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M4 2.5v11l9-5.5z" fill="currentColor" />
        </svg>
      </button>
      <button className="tbtn" title="Stop (sends Ctrl+C to the terminal)" aria-label="Stop" onClick={props.onStop}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor" />
        </svg>
      </button>
      <span className="crumb" data-tauri-drag-region>{props.title}</span>
      {props.branch && (
        <span className="branch" title="Current git branch" data-tauri-drag-region>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="6" cy="5" r="2" />
            <circle cx="6" cy="19" r="2" />
            <circle cx="18" cy="8" r="2" />
            <path d="M6 7v10M18 10c0 5-6 4-12 7" />
          </svg>
          {props.branch}
        </span>
      )}

      <button className="search" onClick={props.onAsk} title="Ask the Mentor (⌘K)">
        <b>{props.title}</b>
        {props.context && (
          <>
            <span>›</span>
            <span>{props.context}</span>
          </>
        )}
        <span className="sep" />
        <span className={props.activity ? "act busy" : "act"}>{props.activity ?? "Ready"}</span>
        <kbd>⌘K</kbd>
        {/* A thin blue line along the bottom while something is working, like Xcode's activity view. */}
        <span className={props.activity ? "actbar on" : "actbar"} />
      </button>

      <button className="mods" onClick={props.onOpenModels} title="Models">
        {props.models.map((m) => (
          <span key={m.label}>
            <span className={DOT[m.state]} />
            {m.label}
          </span>
        ))}
      </button>
    </header>
  );
}
