/**
 * `ui_kit` module: draws a split layout (splitLayout.ts): each pane in its rectangle, a thin
 * draggable divider between neighbours, and, while something is dragged over a pane, a soft
 * highlight of where it would land (a side, or the whole pane; the drag itself is paneDrag.ts).
 *
 * Used by the Code screen (editor groups side by side) and the terminal module (several shells
 * side by side). It knows nothing about files or shells: the caller draws each pane's inside
 * with `renderPane`, and decides what a drop means (see paneDrag.ts).
 *
 * Every pane is a direct child of one container, keyed by its id, and placed by percentages.
 * So when the layout changes (a split, a move) React keeps each pane's component: a shell keeps
 * running and an editor keeps its place. See the note at the top of splitLayout.ts.
 *
 * Styles: `.splitview` rules in src/styles/app.css. While a divider is dragged,
 * `html.resizing-panes` is set so the resize cursor shows everywhere and text is not selected.
 */
import { PointerEvent, ReactNode, RefObject, useRef } from "react";
import { LayoutDivider, LayoutNode, layoutDividers, leafRects } from "./splitLayout";
import type { PaneDropTarget } from "./paneDrag";

/** What the view needs from its caller. */
export interface SplitViewProps {
  /**
   * A name for this view ("editor", "terminal"), written on its panes, so a drag started in
   * one view (paneDrag.ts) only lands on panes of the same view.
   */
  name: string;
  layout: LayoutNode;
  /** Draws the inside of the pane with this id. */
  renderPane: (id: string) => ReactNode;
  /** A divider was dragged: put it at `boundary` (0 to 1 along split `splitId`), each side keeping `minShare`. */
  onResize: (splitId: string, index: number, boundary: number, minShare: number) => void;
  /** Optional: where a drag in progress would land, to highlight it; null or missing when nothing is dragged. */
  dropTarget?: PaneDropTarget | null;
  /** Optional: an extra class for a pane's box (for example the focused one). */
  paneClassName?: (id: string) => string;
  /** Optional: the narrowest a pane may be dragged, in px. */
  minPanePx?: number;
  /** Optional: a class for the container. */
  className?: string;
}

/** Class put on `<html>` while a divider is dragged (styled in src/styles/app.css). */
const DRAGGING_CLASS = "resizing-panes";

/** The narrowest a pane may be dragged by default, in px: room for a tab or a short prompt. */
const DEFAULT_MIN_PANE_PX = 160;

/** Percent string for a CSS position. */
function percent(fraction: number): string {
  return `${fraction * 100}%`;
}

/** The split layout's panes and dividers. Side effect: a class on `<html>` while dragging a divider. */
export function SplitView({ name, layout, renderPane, onResize, dropTarget, paneClassName, minPanePx = DEFAULT_MIN_PANE_PX, className }: SplitViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rects = leafRects(layout);
  const dividers = layoutDividers(layout);
  const target = dropTarget?.view === name ? dropTarget : null;

  return (
    <div className={`splitview${className ? ` ${className}` : ""}`} ref={containerRef}>
      {rects.map((rect) => (
        <div
          key={rect.id}
          className={`splitpane${paneClassName ? ` ${paneClassName(rect.id)}` : ""}`}
          data-split-view={name}
          data-pane-id={rect.id}
          style={{ left: percent(rect.x), top: percent(rect.y), width: percent(rect.width), height: percent(rect.height) }}
        >
          {renderPane(rect.id)}
          {target?.paneId === rect.id && <div className={`splitdrop ${target.side}`} aria-hidden />}
        </div>
      ))}
      {dividers.map((divider) => (
        <Divider
          key={`${divider.splitId}:${divider.index}`}
          divider={divider}
          containerRef={containerRef}
          minPanePx={minPanePx}
          onResize={onResize}
        />
      ))}
    </div>
  );
}

/**
 * One divider: a 1 px line with a wider strip to grab. Uses pointer capture so the drag keeps
 * going when the pointer runs ahead of the strip.
 */
function Divider(props: {
  divider: LayoutDivider;
  containerRef: RefObject<HTMLDivElement | null>;
  minPanePx: number;
  onResize: SplitViewProps["onResize"];
}) {
  const { divider, containerRef, minPanePx, onResize } = props;
  const row = divider.direction === "row";
  const { splitRect } = divider;
  const style = row
    ? { left: percent(divider.at), top: percent(splitRect.y), height: percent(splitRect.height) }
    : { top: percent(divider.at), left: percent(splitRect.x), width: percent(splitRect.width) };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (event.button !== 0 || !container) return;
    event.preventDefault(); // No text selection in the editor while dragging.
    const strip = event.currentTarget;
    strip.setPointerCapture(event.pointerId);
    document.documentElement.classList.add(DRAGGING_CLASS);
    const onMove = (move: globalThis.PointerEvent) => {
      const box = container.getBoundingClientRect();
      // Pointer position as a fraction of the whole layout, then of this split.
      const along = row ? (move.clientX - box.left) / box.width : (move.clientY - box.top) / box.height;
      const splitStart = row ? splitRect.x : splitRect.y;
      const splitLength = row ? splitRect.width : splitRect.height;
      const splitPx = (row ? box.width : box.height) * splitLength;
      onResize(divider.splitId, divider.index, (along - splitStart) / splitLength, splitPx > 0 ? minPanePx / splitPx : 0);
    };
    const onUp = () => {
      strip.removeEventListener("pointermove", onMove);
      strip.removeEventListener("pointerup", onUp);
      strip.removeEventListener("pointercancel", onUp);
      document.documentElement.classList.remove(DRAGGING_CLASS);
    };
    strip.addEventListener("pointermove", onMove);
    strip.addEventListener("pointerup", onUp);
    strip.addEventListener("pointercancel", onUp);
  };

  return (
    <div
      className={`splitdivider ${divider.direction}`}
      style={style}
      role="separator"
      aria-orientation={row ? "vertical" : "horizontal"}
      aria-label="Resize panes"
      title="Drag to resize"
      onPointerDown={onPointerDown}
    />
  );
}
