/**
 * `files` module: where a right-click menu should sit so all of it stays on screen.
 *
 * Used by TreeMenu.tsx after the menu has been drawn once and measured. Pure arithmetic, no
 * DOM, so it can be tested on its own (menuPosition.test.ts).
 */

/** A point or a size in CSS pixels. */
export type Box = { x: number; y: number; width: number; height: number };

/** Space kept between the menu and the window edge, in pixels (one step of the 4 px grid). */
const EDGE_GAP = 8;

/**
 * Picks the menu's top-left corner for a right-click at (`pointer.x`, `pointer.y`).
 *
 * The menu opens down and to the right of the pointer, like macOS menus. If it would run past
 * the bottom edge it flips to open upward from the pointer; past the right edge it flips to open
 * leftward. If it still does not fit (a tiny window), it is pushed back inside, `EDGE_GAP` from
 * the edge, so the top rows are always reachable.
 *
 * @param pointer where the click happened; `width`/`height` are the menu's measured size.
 * @param viewport the window's inner width and height, in pixels.
 * @returns the `left` and `top` to give the menu. No side effects.
 */
export function placeMenu(pointer: Box, viewport: { width: number; height: number }): { left: number; top: number } {
  let left = pointer.x;
  let top = pointer.y;
  if (left + pointer.width > viewport.width - EDGE_GAP) left = pointer.x - pointer.width;
  if (top + pointer.height > viewport.height - EDGE_GAP) top = pointer.y - pointer.height;
  left = clamp(left, EDGE_GAP, viewport.width - pointer.width - EDGE_GAP);
  top = clamp(top, EDGE_GAP, viewport.height - pointer.height - EDGE_GAP);
  return { left, top };
}

// Keeps `value` between `low` and `high`; `low` wins when the window is smaller than the menu,
// so the menu's top-left (and its first rows) never go off screen.
function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(value, high));
}
