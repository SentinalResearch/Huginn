/**
 * `terminal` module: the Terminal panel's top edge, which the person drags to make the panel
 * taller or shorter. Double-clicking it puts the panel back to its normal height.
 *
 * Used by TerminalSheet.tsx. It only reports the wanted height; the Code screen (usePanels.ts)
 * owns the height, keeps it in range and moves the editor to make room.
 *
 * While dragging, `html.resizing-terminal` is set so app.css can switch off the panel's and
 * editor's slide transitions (otherwise they lag 0.4 s behind the pointer) and show the
 * resize cursor everywhere, even when the pointer runs ahead of the thin edge.
 */
import type { PointerEvent } from "react";

/** Class put on `<html>` for the length of a drag (styled in src/styles/app.css). */
const DRAGGING_CLASS = "resizing-terminal";

/** What the edge needs from the panel. */
export interface ResizeEdgeProps {
  /** The panel's height in px when the drag starts. */
  height: number;
  /** Called on every pointer move with the wanted height in px (not yet clamped). */
  onResize: (height: number) => void;
  /** Double-click: back to the normal height. */
  onReset: () => void;
}

/**
 * The draggable edge. Uses pointer capture, so the drag keeps going when the pointer leaves
 * the edge or the window. Side effect: toggles a class on `<html>` while dragging.
 */
export function ResizeEdge({ height, onResize, onReset }: ResizeEdgeProps) {
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault(); // Stops text selection in the editor while dragging.
    const edge = event.currentTarget;
    const startY = event.clientY;
    const startHeight = height;
    edge.setPointerCapture(event.pointerId);
    document.documentElement.classList.add(DRAGGING_CLASS);

    // The panel grows upward, so moving the pointer up (smaller clientY) makes it taller.
    const onMove = (move: globalThis.PointerEvent) => onResize(startHeight + (startY - move.clientY));
    const onUp = () => {
      edge.removeEventListener("pointermove", onMove);
      edge.removeEventListener("pointerup", onUp);
      edge.removeEventListener("pointercancel", onUp);
      document.documentElement.classList.remove(DRAGGING_CLASS);
    };
    edge.addEventListener("pointermove", onMove);
    edge.addEventListener("pointerup", onUp);
    edge.addEventListener("pointercancel", onUp);
  };

  return (
    <div
      className="tresize"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize terminal"
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onDoubleClick={onReset}
    />
  );
}
