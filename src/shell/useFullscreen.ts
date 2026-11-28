/**
 * App shell: marks the page with `html.fullscreen` while the window is in macOS full screen.
 *
 * In full screen macOS hides the traffic-light buttons (it shows them in its own title bar when
 * the mouse reaches the top; src-tauri/src/window_buttons.rs leaves that alone), so the header must not keep empty room
 * for them (see app.css). The window's size changes when entering or leaving full screen, so we
 * ask Tauri on every resize. Used once, in App.tsx.
 *
 * In full screen, when the mouse reaches the top, macOS slides in its title bar with the window
 * buttons. The Rust side (src-tauri/src/window_buttons/full_screen.rs) makes that bar
 * see-through and sends "titlebar-reveal" with how far, in pixels, the header must slide down so
 * the buttons sit in the header's row, like Safari's address bar. This writes it to the CSS
 * variable `--reveal` and the class `html.revealed` (app.css slides the window by it).
 */
import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";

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
    const stopReveal = listen<number>("titlebar-reveal", (event) => showReveal(event.payload));
    return () => {
      stop.then((unlisten) => unlisten()).catch(() => undefined);
      stopReveal.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, []);
}

/** Slides the app down by `pixels` (0 puts it back). Side effect: <html> class and variable. */
function showReveal(pixels: number): void {
  const root = document.documentElement;
  root.style.setProperty("--reveal", `${Math.max(0, pixels)}px`);
  root.classList.toggle("revealed", pixels > 0);
}
