/**
 * `model_settings` module: small pieces shared by the parts of the Models settings view
 * (ModelsView.tsx, EndpointsSection.tsx, RolesSection.tsx, TrySection.tsx): role names, the
 * segmented control, the progress line and a clock for elapsed times.
 *
 * Internal to the view; other modules use ModelsView through index.ts. Styles: models-view.css.
 */
import { useEffect, useState } from "react";
import type { Role, Thinking } from "./settings";

/** Text shown for each role. */
export const ROLE_INFO: Record<Role, { title: string; about: string }> = {
  completions: { title: "Completions", about: "Ghost text as you type. Needs to be fast; a small coder model." },
  mentor: { title: "Mentor", about: "Chat, reviews and hints. Thinking off keeps it quick." },
  planner: { title: "Planner", about: "Plans and project decisions. Thinking makes it slower but more careful." },
};

/** Labels for the thinking levels. */
export const THINKING_LABEL: Record<Thinking, string> = { off: "Off", low: "Low", medium: "Medium", high: "High", auto: "Auto" };

/** Refreshes `now` every half second while `on`, for elapsed-time labels. */
export function useClock(on: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}

/** Props for Segmented. */
export interface SegmentedProps<T extends string> {
  /** The choices, in order, with their labels. */
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Read out by screen readers, e.g. "Thinking". */
  label: string;
}

/** A segmented control in the mockup's `.envs` style (the code screen's environment picker). */
export function Segmented<T extends string>({ options, value, onChange, label }: SegmentedProps<T>) {
  return (
    <div className="envs" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} role="radio" aria-checked={option.value === value} className={option.value === value ? "on" : ""} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Props for SetProgress. */
export interface SetProgressProps {
  /** 0 to 1, or null while the end is unknown (a soft moving band is drawn instead). */
  value: number | null;
  /** Short text under the bar, e.g. "Loading into memory… 12 s". */
  label: string;
  /** True once finished: the bar turns green ("ready" and "done" are the only green). */
  done?: boolean;
}

/** A thin `.prog` bar with a line of text under it. */
export function SetProgress({ value, label, done = false }: SetProgressProps) {
  const unknown = value === null;
  const classes = ["prog", unknown ? "set-busy" : "", done ? "set-done" : ""].filter(Boolean).join(" ");
  return (
    <div className="set-prog">
      <div className={classes} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={unknown ? undefined : Math.round(value * 100)} aria-label={label}>
        <b style={unknown ? undefined : { width: `${Math.round(value * 100)}%` }} />
      </div>
      <small>{label}</small>
    </div>
  );
}
