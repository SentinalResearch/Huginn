/**
 * App shell: marks the page with `html.fullscreen` while the window is in macOS full screen.
 *
 * In full screen macOS hides the traffic-light buttons (it shows them in its own title bar when
 * the mouse reaches the top; src-tauri/src/window_buttons.rs leaves that alone), so the header must not keep empty room
 * for them (see app.css). The window's size changes when entering or leaving full screen, so we
 * ask Tauri on every resize. Used once, in App.tsx.
 */
import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** Keeps `html.fullscreen` in step with the window. Side effect: toggles a class on <html>. */
export function useFullscreen(): void {
  useEffect(() => {
    const window = getCurrentWindow();
    const check = () =>
      window
        .isFullscreen()
        .then((on) => document.documentElement.classList.toggle("fullscreen", on))
        .catch(() => undefined); // Outside Tauri (tests, browser): nothing to do.
    check();
    const stop = window.onResized(check);
    return () => {
      stop.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, []);
}
