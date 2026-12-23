/**
 * App shell: the Appearance part of the Settings page (⌘,): Light, Dark or Auto. App.tsx hands
 * it to SettingsPage.tsx as the first section.
 *
 * Drawn in the mockup's language: an `.over` label over an ink rule, and the segmented control
 * of the code screen's environment picker (`.envs`). The page layout the mockup has no screen
 * for lives in settings.css, which every Settings section shares.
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

/** The Appearance section. */
export function AppearanceSection({ mode, onMode }: AppearanceSectionProps) {
  return (
    <div className="setp">
      <section className="sets rise">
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
