/**
 * `sessions` module: writes waiting saves before the app quits.
 *
 * When the person quits (⌘Q, the menu, or closing the window), Rust holds the quit and sends
 * `app-will-quit` (src-tauri/src/sessions/quit.rs). This hook writes every waiting save, then
 * tells Rust it may quit. If this never answers, Rust quits on its own after a short wait.
 */
import { useEffect } from "react";
import { onAppWillQuit, readyToQuit } from "./api";
import { flushStateSaves } from "./state";

/** Saves everything waiting, then lets the app quit. Use once, in App.tsx. Side effects: writes, quits. */
export function useSaveBeforeQuit(): void {
  useEffect(() => {
    const stop = onAppWillQuit(() => {
      void flushStateSaves().finally(() => readyToQuit().catch(() => undefined));
    });
    return () => {
      stop.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, []);
}
