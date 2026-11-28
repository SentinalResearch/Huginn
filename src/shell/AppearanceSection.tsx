/**
 * App shell: the top of the Settings page (⌘,): the serif "Settings" title and the Appearance
 * choice (Light, Dark, Auto). App.tsx renders it above the Models settings (ModelsView).
 *
 * Drawn in the mockup's language: a serif 40/48 title, an `.over` label over an ink rule, and
 * the segmented control of the code screen's environment picker (`.envs`). The few layout rules
 * the mockup has no screen for live in settings.css, which ModelsView shares.
 */
import type { AppearanceMode } from "./useAppearance";
import "./settings.css";

/** The three modes, in the order shown. */
const MODES: { mode: AppearanceMode; label: string }[] = [
  { mode: "light", label: "Light" },
  { mode: "dark", label: "Dark" },
  { mode: "auto", label: "Auto" },
];

/** Props for AppearanceSection. */
export interface AppearanceSectionProps {
  mode: AppearanceMode;
  /** Called with the chosen mode; useAppearance saves it and applies it. */
  onMode: (mode: AppearanceMode) => void;
}

/** The Settings title and the Appearance row. */
export function AppearanceSection({ mode, onMode }: AppearanceSectionProps) {
  return (
    <div className="setp set-top">
      <p className="over rise">Settings</p>
      <h1 className="rise" style={{ "--i": 1 } as React.CSSProperties}>Make the editor yours.</h1>
      <p className="lead rise" style={{ "--i": 2 } as React.CSSProperties}>How it looks, how much ghost text gives away, and which local models do the work. Everything stays on your machines.</p>
      <section className="sets rise" style={{ "--i": 3 } as React.CSSProperties}>
        <p className="over">Appearance</p>
        <div className="setrow">
          <div className="grow">
            <b>Light, dark or automatic</b>
            <small>Auto follows your Mac's light or dark setting.</small>
          </div>
          <div className="envs" role="radiogroup" aria-label="Appearance">
            {MODES.map(({ mode: m, label }) => (
              <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? "on" : ""} onClick={() => onMode(m)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
