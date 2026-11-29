/**
 * App shell: applies the window zoom from the editor settings, and the ⌘= ⌘- ⌘0 keys.
 *
 * Uses the webview's own page zoom (Tauri's `setZoom`), like a browser's ⌘+: everything grows
 * together, and Monaco and xterm.js measure themselves correctly. A CSS `zoom` on the page was
 * rejected: Monaco then puts the cursor and clicks in the wrong place.
 * Used by App.tsx. Needs the `core:webview:allow-set-webview-zoom` permission
 * (src-tauri/capabilities/default.json).
 */
import { useEffect } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { nextZoom } from "../modules/editor";
import { isRecordingShortcut } from "../modules/keyboard";

/** ⌘ + key → which way it zooms (1 in, -1 out, 0 back to 100 %). "+" is ⌘⇧= on a US keyboard. */
const ZOOM_KEYS: Record<string, 1 | -1 | 0> = { "=": 1, "+": 1, "-": -1, "0": 0 };

/**
 * Keeps the window at `zoom` (1 = 100 %), and lets ⌘= ⌘- ⌘0 change it through `onZoom`.
 * Side effects: the webview's zoom; a window keydown listener.
 */
export function useZoom(zoom: number, onZoom: (zoom: number) => void): void {
  useEffect(() => {
    // Ignored outside Tauri (tests, a plain browser).
    getCurrentWebview().setZoom(zoom).catch(() => undefined);
  }, [zoom]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || isRecordingShortcut()) return;
      const direction = ZOOM_KEYS[event.key];
      if (direction === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      onZoom(nextZoom(zoom, direction));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [zoom, onZoom]);
}
