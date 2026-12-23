/**
 * `ui_kit` module: the layout of split panes, as plain data. Used by the editor groups (code
 * side by side) and by the Terminal panel (several shells side by side), both through
 * `SplitView.tsx`, which draws what this file works out.
 *
 * A layout is a small tree. Each leaf is one pane, known only by its id: what is inside the
 * pane (a file, a shell) is kept by the caller. Each split lays its children out in a row
 * (side by side) or a column (one above the other), with a share of the room for each.
 *
 *   split(row, [0.5, 0.5])
 *   ├── leaf "a"                    ┌──────┬──────┐
 *   └── split(column, [0.6, 0.4])   │      │  b   │
 *       ├── leaf "b"                │  a   ├──────┤
 *       └── leaf "c"                │      │  c   │
 *                                   └──────┴──────┘
 *
 * Every function here is pure: it returns a new tree and never changes the one it was given.
 * There is no React or DOM code; splitLayout.test.ts shows every behaviour.
 *
 * Why a flat list of rectangles (`leafRects`) and not nested flex boxes: the drawing places
 * every pane straight inside one container, keyed by its id. A pane that moves to another part
 * of the tree then keeps its React component, so a shell keeps running and an editor keeps its
 * scroll and undo history. Nested boxes would unmount and remount it.
 */

/** Side by side ("row") or one above the other ("column"). */
export type SplitDirection = "row" | "column";

/** One pane. Its id is the caller's (a group id, a terminal id). */
export interface LayoutLeaf {
  kind: "leaf";
  id: string;
}

/** Two or more parts laid out in one direction. */
export interface LayoutSplit {
  kind: "split";
  /** Stable id, so a divider being dragged can name its split. */
  id: string;
  direction: SplitDirection;
  children: LayoutNode[];
  /** Each child's share of the room, from 0 to 1, in the same order; they add up to 1. */
  sizes: number[];
}

/** A pane or a split. */
export type LayoutNode = LayoutLeaf | LayoutSplit;

/** Where a pane goes relative to another one: beside it on a side, or (for drops) into it. */
export type DropSide = "left" | "right" | "top" | "bottom" | "center";

/** A rectangle as fractions of the whole layout (0 to 1), so it works at any pixel size. */
export interface LayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where one pane is drawn. */
export interface LeafRect extends LayoutRect {
  id: string;
}

/** A draggable line between two neighbours of a split. */
export interface LayoutDivider {
  /** The split it belongs to. */
  splitId: string;
  /** It sits between child `index` and child `index + 1`. */
  index: number;
  direction: SplitDirection;
  /** The split's own rectangle, to turn a pointer position into a share. */
  splitRect: LayoutRect;
  /** The divider's position along the split, as a fraction of the whole layout (x for a row, y for a column). */
  at: number;
}

/** The smallest share a pane may be dragged down to, inside its split. */
export const MIN_SHARE = 0.1;

/** A layout with one pane. */
export function singleLeaf(id: string): LayoutLeaf {
  return { kind: "leaf", id };
}

/** Every pane id, in reading order (left to right, top to bottom). */
export function leafIds(node: LayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  return node.children.flatMap(leafIds);
}

/** True when a pane with this id is in the layout. */
export function hasLeaf(node: LayoutNode, id: string): boolean {
  return leafIds(node).includes(id);
}

/** The row or column a side splits in: left and right are side by side. */
function directionOf(side: DropSide): SplitDirection {
  return side === "left" || side === "right" ? "row" : "column";
}

/** True when the new pane goes before (left of or above) the one it is placed next to. */
function goesBefore(side: DropSide): boolean {
  return side === "left" || side === "top";
}

/**
 * Puts a new pane `newId` beside the pane `targetId`, on `side`. The two share the room the
 * target had. If the target's split already runs in that direction, the new pane joins it as
 * a sibling (three columns, not a column inside a column). "center" is treated as "right".
 * Returns the layout unchanged when `targetId` is not in it or `newId` already is.
 */
export function splitLeaf(node: LayoutNode, targetId: string, newId: string, side: DropSide): LayoutNode {
  if (!hasLeaf(node, targetId) || hasLeaf(node, newId)) return node;
  const placed: DropSide = side === "center" ? "right" : side;
  return insertBeside(node, targetId, newId, placed, freshSplitId(node));
}

/**
 * An id no split in the layout has yet: "split-1", "split-2", … Counting from the ids in the
 * tree (not a global counter) keeps this pure, and a restored layout continues its own count.
 */
function freshSplitId(node: LayoutNode): string {
  const taken = splitIds(node);
  let number = 1;
  while (taken.includes(`split-${number}`)) number++;
  return `split-${number}`;
}

/** Every split's id in the layout. */
function splitIds(node: LayoutNode): string[] {
  if (node.kind === "leaf") return [];
  return [node.id, ...node.children.flatMap(splitIds)];
}

/** Walks down to the target and inserts the new pane there (see splitLeaf). */
function insertBeside(node: LayoutNode, targetId: string, newId: string, side: DropSide, splitId: string): LayoutNode {
  const fresh = singleLeaf(newId);
  if (node.kind === "leaf") {
    // The target is the whole layout (or a child of a split in the other direction).
    const children = goesBefore(side) ? [fresh, node] : [node, fresh];
    return { kind: "split", id: splitId, direction: directionOf(side), children, sizes: [0.5, 0.5] };
  }
  const index = node.children.findIndex((child) => child.kind === "leaf" && child.id === targetId);
  if (index !== -1 && node.direction === directionOf(side)) {
    // Join this split: the target's share is halved between it and the new pane.
    const half = node.sizes[index] / 2;
    const at = goesBefore(side) ? index : index + 1;
    const children = [...node.children];
    children.splice(at, 0, fresh);
    const sizes = [...node.sizes];
    sizes.splice(index, 1, half, half);
    return { ...node, children, sizes };
  }
  const children = node.children.map((child) =>
    hasLeaf(child, targetId) ? insertBeside(child, targetId, newId, side, splitId) : child,
  );
  return { ...node, children };
}

/**
 * Takes the pane `id` out. Its share goes to its neighbours in proportion; a split left with a
 * single child is replaced by that child. Returns null when the last pane is removed, and the
 * layout unchanged when `id` is not in it.
 */
export function removeLeaf(node: LayoutNode, id: string): LayoutNode | null {
  if (node.kind === "leaf") return node.id === id ? null : node;
  if (!hasLeaf(node, id)) return node;
  const kept: LayoutNode[] = [];
  const keptSizes: number[] = [];
  node.children.forEach((child, index) => {
    const next = removeLeaf(child, id);
    if (next === null) return;
    kept.push(next);
    keptSizes.push(node.sizes[index]);
  });
  if (kept.length === 0) return null;
  if (kept.length === 1) return kept[0];
  return { ...node, children: kept, sizes: normalise(keptSizes) };
}

/**
 * Moves pane `id` beside pane `targetId` on `side` (drag and drop). Moving a pane onto itself,
 * or "center", changes nothing: dropping into a pane is the caller's business (moving a tab
 * into another group), not a layout change.
 */
export function moveLeaf(node: LayoutNode, id: string, targetId: string, side: DropSide): LayoutNode {
  if (id === targetId || side === "center" || !hasLeaf(node, id) || !hasLeaf(node, targetId)) return node;
  const without = removeLeaf(node, id);
  return without ? splitLeaf(without, targetId, id, side) : node;
}

/**
 * Moves the divider between child `index` and `index + 1` of split `splitId` so that it sits
 * at `boundary`, a fraction (0 to 1) along that split. Only those two neighbours change size,
 * and each keeps at least `minShare` of the split. Unknown splits leave the layout unchanged.
 */
export function resizeSplit(node: LayoutNode, splitId: string, index: number, boundary: number, minShare = MIN_SHARE): LayoutNode {
  if (node.kind === "leaf") return node;
  if (node.id !== splitId) {
    return { ...node, children: node.children.map((child) => resizeSplit(child, splitId, index, boundary, minShare)) };
  }
  if (index < 0 || index + 1 >= node.sizes.length) return node;
  const before = node.sizes.slice(0, index).reduce((sum, size) => sum + size, 0);
  const pair = node.sizes[index] + node.sizes[index + 1];
  // Keep both neighbours at least `minShare` wide (or half the pair, if the pair is tiny).
  const least = Math.min(minShare, pair / 2);
  const first = clamp(boundary - before, least, pair - least);
  const sizes = [...node.sizes];
  sizes[index] = first;
  sizes[index + 1] = pair - first;
  return { ...node, sizes };
}

/**
 * Where every pane is drawn, as fractions of the whole layout, in reading order. `area` is
 * the rectangle the layout fills (the whole of it, unless called for a part of the tree).
 */
export function leafRects(node: LayoutNode, area: LayoutRect = WHOLE): LeafRect[] {
  if (node.kind === "leaf") return [{ id: node.id, ...area }];
  return childRects(node, area).flatMap((rect, index) => leafRects(node.children[index], rect));
}

/** Every divider in the layout, for drawing and dragging. */
export function layoutDividers(node: LayoutNode, area: LayoutRect = WHOLE): LayoutDivider[] {
  if (node.kind === "leaf") return [];
  const rects = childRects(node, area);
  const own = rects.slice(1).map((rect, index) => ({
    splitId: node.id,
    index,
    direction: node.direction,
    splitRect: area,
    at: node.direction === "row" ? rect.x : rect.y,
  }));
  const inner = node.children.flatMap((child, index) => layoutDividers(child, rects[index]));
  return [...own, ...inner];
}

/**
 * Which side of a pane a pointer is over, for showing and doing a drop. `x` and `y` are the
 * pointer's position inside the pane as fractions (0 to 1). The outer quarter on each side
 * means "beside it on that side"; the middle means "into it".
 */
export function dropSideAt(x: number, y: number): DropSide {
  const EDGE = 0.25;
  // The closest edge wins, so the corners split the way the pointer is nearest to.
  const distances: [DropSide, number][] = [
    ["left", x],
    ["right", 1 - x],
    ["top", y],
    ["bottom", 1 - y],
  ];
  const [side, distance] = distances.reduce((best, next) => (next[1] < best[1] ? next : best));
  return distance < EDGE ? side : "center";
}

/** The whole layout as a rectangle. */
const WHOLE: LayoutRect = { x: 0, y: 0, width: 1, height: 1 };

/** The rectangle of each child of a split inside the split's `area`. */
function childRects(node: LayoutSplit, area: LayoutRect): LayoutRect[] {
  let offset = 0;
  return node.sizes.map((size) => {
    const rect =
      node.direction === "row"
        ? { x: area.x + area.width * offset, y: area.y, width: area.width * size, height: area.height }
        : { x: area.x, y: area.y + area.height * offset, width: area.width, height: area.height * size };
    offset += size;
    return rect;
  });
}

/** Scales shares so they add up to 1 again (after a child was removed). */
function normalise(sizes: number[]): number[] {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  return total > 0 ? sizes.map((size) => size / total) : sizes.map(() => 1 / sizes.length);
}

/** Keeps `value` between `low` and `high`. */
function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/**
 * True when `value` looks like a layout this file made (for restoring a saved one). Checks the
 * shape only, so a damaged saved session falls back to a fresh layout instead of crashing.
 */
export function isLayoutNode(value: unknown): value is LayoutNode {
  if (typeof value !== "object" || value === null) return false;
  // Read loosely: a saved value may have any shape until checked.
  const node = value as { kind?: unknown; id?: unknown; direction?: unknown; children?: unknown; sizes?: unknown };
  if (node.kind === "leaf") return typeof node.id === "string";
  if (node.kind !== "split" || typeof node.id !== "string") return false;
  if (node.direction !== "row" && node.direction !== "column") return false;
  if (!Array.isArray(node.children) || !Array.isArray(node.sizes)) return false;
  return node.children.length === node.sizes.length && node.children.length >= 2 && node.children.every(isLayoutNode);
}
