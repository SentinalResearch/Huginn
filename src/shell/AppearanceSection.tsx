/**
 * App shell: the Appearance choice (Light, Dark, Auto) at the top of the Settings page.
 */
import type { AppearanceMode } from "./useAppearance";

const MODES: { mode: AppearanceMode; label: string }[] = [
  { mode: "light", label: "Light" },
  { mode: "dark", label: "Dark" },
  { mode: "auto", label: "Auto" },
];

export function AppearanceSection({ mode, onMode }: { mode: AppearanceMode; onMode: (mode: AppearanceMode) => void }) {
  return (
    <section className="page page-top">
      <h2 className="st rule">Settings</h2>
      <div className="st box" style={{ "--i": 1 } as React.CSSProperties}>
        <div>
          <div>
            <b>Appearance</b>
            <small>Auto follows your Mac's light or dark setting.</small>
          </div>
          <div className="seg" role="radiogroup" aria-label="Appearance">
            {MODES.map(({ mode: m, label }) => (
              <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? "on" : ""} onClick={() => onMode(m)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
