/**
 * App shell: the bar across the top of the window.
 *
 * The window has no native title bar (see `titleBarStyle` in tauri.conf.json); macOS draws the
 * traffic lights over the left of this bar, and dragging the bar moves the window.
 * Shows the project name, and which models are ready, as in the Calm editor mockup.
 */

/** One model shown in the bar. */
export interface ModelBadge {
  label: string;
  /** ready: green dot. busy: clay dot that breathes. missing: grey dot. */
  state: "ready" | "busy" | "missing";
}

export interface TitleBarProps {
  /** Bold part of the title, for example the project name. */
  title: string;
  /** Optional second part, for example "Models". */
  subtitle?: string;
  models: ModelBadge[];
  onOpenModels: () => void;
}

/** CSS class for each badge state. */
const DOT: Record<ModelBadge["state"], string> = { ready: "dot", busy: "dot think", missing: "dot idle" };

export function TitleBar({ title, subtitle, models, onOpenModels }: TitleBarProps) {
  return (
    // data-tauri-drag-region makes empty parts of the bar move the window.
    <header className="bar" data-tauri-drag-region>
      <span className="title" data-tauri-drag-region>
        <b>{title}</b>
        {subtitle && ` · ${subtitle}`}
      </span>
      <button className="models" onClick={onOpenModels} title="Model settings">
        {models.map((m) => (
          <span key={m.label}>
            <span className={DOT[m.state]} />
            {m.label}
          </span>
        ))}
      </button>
    </header>
  );
}
