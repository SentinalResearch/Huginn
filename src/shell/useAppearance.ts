/**
 * App shell: Light, Dark or Auto appearance, as in the Mentor editor mockup.
 *
 * "auto" follows the macOS setting. The choice is remembered in localStorage. The resolved
 * theme is written to <html data-mode="light|dark">, which App.css uses to swap colors, and
 * returned so the editor and terminal can match.
 */
import { useEffect, useState } from "react";

export type AppearanceMode = "light" | "dark" | "auto";

/** localStorage key for the person's choice. */
const STORAGE_KEY = "learn-editor.appearance.v1";

/** The media query the browser updates when the macOS appearance changes. */
const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Reads the saved choice; anything unknown means "auto". */
function loadMode(): AppearanceMode {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved === "light" || saved === "dark" ? saved : "auto";
}

/** Returns the chosen mode, a setter, and the theme actually showing ("light" or "dark"). */
export function useAppearance(): { mode: AppearanceMode; setMode: (mode: AppearanceMode) => void; theme: "light" | "dark" } {
  const [mode, setModeState] = useState<AppearanceMode>(loadMode);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(DARK_QUERY).matches);

  // Follow macOS while in Auto.
  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const theme = mode === "auto" ? (systemDark ? "dark" : "light") : mode;

  // Tell the stylesheet which colors to use.
  useEffect(() => {
    document.documentElement.dataset.mode = theme;
  }, [theme]);

  const setMode = (next: AppearanceMode) => {
    localStorage.setItem(STORAGE_KEY, next);
    setModeState(next);
  };

  return { mode, setMode, theme };
}
