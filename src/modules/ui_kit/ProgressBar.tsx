/**
 * `ui_kit` module: a thin progress bar with an optional label underneath.
 *
 * Give `value` from 0 to 1 for known progress. Give `null` when the end is unknown (for example
 * while a model loads): the bar then shows a soft moving band instead of a fill.
 * Styles: `.progress` in App.css.
 */

export interface ProgressBarProps {
  /** 0 to 1, or null for "working, end unknown". */
  value: number | null;
  /** Short text under the bar, for example "Writing… 34 tokens/s · 6 s". */
  label?: string;
  /** "clay" while a model works (default), "sage" for finished. */
  tone?: "clay" | "sage";
}

export function ProgressBar({ value, label, tone = "clay" }: ProgressBarProps) {
  const unknown = value === null;
  return (
    <div className="progress-wrap">
      <div
        className={`progress ${tone}${unknown ? " unknown" : ""}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={unknown ? undefined : Math.round(value * 100)}
        aria-label={label}
      >
        <i style={unknown ? undefined : { width: `${Math.round(value * 100)}%` }} />
      </div>
      {label && <small className="progress-label">{label}</small>}
    </div>
  );
}
