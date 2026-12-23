/**
 * `ui_kit` module: a React hook that runs the concept art (conceptArt.ts) on a <canvas>.
 *
 * Used by the Start screen and the Setup check's arrival view, so both show the same living
 * art. It creates the art once, runs it only while `active` (a still frame under
 * prefers-reduced-motion), and repaints the still frame when the theme changes. Side effects:
 * animation frames while active; a ResizeObserver on the canvas.
 */
import { useEffect, useRef } from "react";
import { ConceptArt, createConceptArt } from "./conceptArt";

/**
 * Runs the art while `active`. `theme` ("light" or "dark") repaints it in the new colours;
 * `names` are its four milestone labels (default: the Start screen's generic ones). Returns
 * the ref to put on the <canvas>. The names are read once, when the canvas first mounts.
 */
export function useConceptArt(active: boolean, theme: "light" | "dark", names?: string[]) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const art = useRef<ConceptArt | null>(null);
  // Kept in a ref so a new array each render does not restart the art.
  const firstNames = useRef(names);

  useEffect(() => {
    if (!canvas.current) return;
    const created = createConceptArt(canvas.current, firstNames.current);
    art.current = created;
    return () => created.dispose();
  }, []);

  useEffect(() => {
    if (!active) return art.current?.stop();
    // One frame later, so the view has its size before the canvas measures it.
    const frame = requestAnimationFrame(() => art.current?.start());
    return () => cancelAnimationFrame(frame);
  }, [active]);

  useEffect(() => {
    // One frame later: App.tsx sets the new colours on <html> in its own effect, after ours.
    const frame = requestAnimationFrame(() => art.current?.redraw());
    return () => cancelAnimationFrame(frame);
  }, [theme]);

  return canvas;
}
