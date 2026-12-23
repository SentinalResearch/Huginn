/**
 * `ui_kit` module: dragging something (a file tab, a shell's title) onto a pane of a
 * SplitView, to put it beside that pane or into it.
 *
 * Built on pointer events, not the browser's HTML drag and drop: inside the Tauri window,
 * HTML drag and drop competes with the window's own file dropping and is unreliable, while
 * pointer events always work. A press only becomes a drag after the pointer moves a few
 * pixels, so a plain click on a tab still just selects it.
 *
 * While dragging, the pane under the pointer is found by its `data-split-view` and
 * `data-pane-id` attributes (written by SplitView.tsx), and `onHover` reports where a drop
 * would land, for the highlight. `html.dragging-pane` is set meanwhile (styled in app.css).
 */
import { DropSide, dropSideAt } from "./splitLayout";

/** Where a drag would land: a pane of a named view, and the side of it (or its middle). */
export interface PaneDropTarget {
  /** The SplitView's `name`. */
  view: string;
  paneId: string;
  side: DropSide;
}

/** What a drag reports. */
export interface PaneDragHandlers {
  /** The pointer moved far enough: this is a drag, not a click. */
  onBegin?: () => void;
  /** The target under the pointer changed (null: over nothing that takes a drop). */
  onHover: (target: PaneDropTarget | null) => void;
  /** The pointer was released over `target` (null: dropped nowhere, nothing happens). */
  onDrop: (target: PaneDropTarget | null) => void;
  /** Optional: which sides a pane offers; without it, every side and the middle. */
  sidesFor?: (paneId: string) => DropSide[];
}

/** How far the pointer must move, in px, before a press counts as a drag. */
const DRAG_THRESHOLD_PX = 4;

/** Class put on `<html>` during a drag (styled in src/styles/app.css). */
const DRAGGING_CLASS = "dragging-pane";

/**
 * Starts following a press that may become a drag onto panes of the view called `view`.
 * Call it from an element's pointerdown. Side effects: window pointer listeners until the
 * pointer is released, and a class on `<html>` while dragging.
 */
export function trackPaneDrag(press: PointerEvent | { clientX: number; clientY: number; button: number }, view: string, handlers: PaneDragHandlers): void {
  if (press.button !== 0) return;
  const startX = press.clientX;
  const startY = press.clientY;
  let dragging = false;
  let target: PaneDropTarget | null = null;

  const onMove = (move: PointerEvent) => {
    if (!dragging && Math.hypot(move.clientX - startX, move.clientY - startY) < DRAG_THRESHOLD_PX) return;
    if (!dragging) {
      dragging = true;
      document.documentElement.classList.add(DRAGGING_CLASS);
      handlers.onBegin?.();
    }
    const next = paneTargetAt(move.clientX, move.clientY, view, handlers.sidesFor);
    if (!sameTarget(next, target)) handlers.onHover(next);
    target = next;
  };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onCancel, true);
    if (!dragging) return;
    document.documentElement.classList.remove(DRAGGING_CLASS);
    handlers.onHover(null);
    handlers.onDrop(target);
  };
  const onCancel = () => {
    target = null; // A cancelled drag drops nothing.
    onUp();
  };
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onCancel, true);
}

/** The pane of view `view` under a point on screen, and which side of it, or null. */
function paneTargetAt(x: number, y: number, view: string, sidesFor?: (paneId: string) => DropSide[]): PaneDropTarget | null {
  const element = document.elementFromPoint(x, y);
  const pane = element?.closest<HTMLElement>(`[data-split-view="${view}"][data-pane-id]`);
  const paneId = pane?.dataset.paneId;
  if (!pane || !paneId) return null;
  const box = pane.getBoundingClientRect();
  const side = dropSideAt((x - box.left) / box.width, (y - box.top) / box.height);
  const offered = sidesFor?.(paneId);
  if (!offered || offered.includes(side)) return { view, paneId, side };
  return offered.includes("center") ? { view, paneId, side: "center" } : null;
}

/** True when two targets are the same pane and side (or both nothing). */
function sameTarget(a: PaneDropTarget | null, b: PaneDropTarget | null): boolean {
  return a?.paneId === b?.paneId && a?.side === b?.side && a?.view === b?.view;
}
