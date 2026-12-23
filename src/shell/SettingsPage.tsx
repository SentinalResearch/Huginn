/**
 * App shell: the Settings page (⌘,) as a full-window layout: a list of sections on the left,
 * and the chosen section filling the rest of the width.
 *
 *   ┌────────────┬──────────────────────────────────────────────┐
 *   │ Settings   │  Editor                                      │
 *   │ Appearance │  Font size ........................ 12 14 16 │
 *   │ Editor   ● │  Tab size ......................... 2  4  8  │
 *   │ Keyboard   │  …                                           │
 *   │ Models     │                                              │
 *   │ Setup check│                                              │
 *   │ [Done]     │                                              │
 *   └────────────┴──────────────────────────────────────────────┘
 *
 * Why a list instead of one long page: the old page stacked every section in a narrow centred
 * column, so most of the window stayed empty while the person scrolled. Each section is still
 * its own component (AppearanceSection, EditorSettingsSection, ShortcutsSection, ModelsView,
 * SetupCheckSection); this file only chooses which one shows. App.tsx passes them in.
 * Styles: settings.css (the page layout; the mockup has no Settings screen).
 */
import { ReactNode, useState } from "react";
import "./settings.css";

/** One entry in the list, and what it shows. */
export interface SettingsPart {
  /** Stable key, e.g. "editor". */
  id: string;
  /** The list's label, e.g. "Keyboard shortcuts". */
  label: string;
  /** One short line under the label, e.g. "Font, tabs, zoom". */
  about: string;
  /** The section itself. */
  content: ReactNode;
}

/** Props for SettingsPage. */
export interface SettingsPageProps {
  parts: SettingsPart[];
  /** Leaves Settings (back to the screen it was opened from). */
  onDone: () => void;
}

/** The section the page last showed, so ⌘, reopens where the person was. Kept for the window's life. */
let lastPart: string | null = null;

/** The Settings page. */
export function SettingsPage({ parts, onDone }: SettingsPageProps) {
  const [chosen, setChosen] = useState(() => parts.find((part) => part.id === lastPart)?.id ?? parts[0]?.id);
  const shown = parts.find((part) => part.id === chosen) ?? parts[0];
  const choose = (id: string) => {
    lastPart = id;
    setChosen(id);
  };
  return (
    <div className="set-page">
      <nav className="set-nav" aria-label="Settings sections">
        <p className="set-title">Settings</p>
        {parts.map((part) => (
          <button key={part.id} className={part.id === shown?.id ? "on" : ""} aria-current={part.id === shown?.id ? "page" : undefined} onClick={() => choose(part.id)}>
            <b>{part.label}</b>
            <small>{part.about}</small>
          </button>
        ))}
        <div className="set-nav-done">
          <button className="btn pri set-sm" onClick={onDone}>Done</button>
          <span className="kb">⌘, closes Settings</span>
        </div>
      </nav>
      {/* key: a new section starts at the top, with its own entrance. */}
      <div className="set-main" key={shown?.id}>
        {shown?.content}
      </div>
    </div>
  );
}
