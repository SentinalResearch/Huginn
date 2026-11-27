/**
 * App shell: follows the macOS light or dark appearance setting.
 *
 * Used by App.tsx to pick colors for the editor and terminal. CSS follows the same setting
 * on its own through `prefers-color-scheme` in App.css.
 */
import { useEffect, useState } from "react";

/** The media query the browser updates when the system appearance changes. */
const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Returns "dark" or "light" and re-renders when the person switches appearance. */
export function useSystemTheme(): "light" | "dark" {
  const [isDark, setIsDark] = useState(() => window.matchMedia(DARK_QUERY).matches);

  // Subscribe once, when the app starts, and unsubscribe if it ever unmounts.
  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return isDark ? "dark" : "light";
}
