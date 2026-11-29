/** Tests for splitLayout.ts. Read them as a list of how split panes behave. */
import { describe, expect, it } from "vitest";
import {
  LayoutNode,
  dropSideAt,
  isLayoutNode,
  layoutDividers,
  leafIds,
  leafRects,
  moveLeaf,
  removeLeaf,
  resizeSplit,
  singleLeaf,
  splitLeaf,
} from "./splitLayout";

/** Two panes side by side: "a" on the left, "b" on the right. */
function twoSideBySide(): LayoutNode {
  return splitLeaf(singleLeaf("a"), "a", "b", "right");
}

describe("splitLeaf", () => {
  it("puts a new pane to the right, each taking half", () => {
    const layout = twoSideBySide();
    expect(leafIds(layout)).toEqual(["a", "b"]);
    expect(leafRects(layout).map((r) => r.width)).toEqual([0.5, 0.5]);
  });

  it("puts a new pane above when split on the top", () => {
    const layout = splitLeaf(singleLeaf("a"), "a", "b", "top");
    expect(leafRects(layout)).toEqual([
      { id: "b", x: 0, y: 0, width: 1, height: 0.5 },
      { id: "a", x: 0, y: 0.5, width: 1, height: 0.5 },
    ]);
  });

  it("a third column joins the row instead of nesting, sharing the split pane's room", () => {
    const layout = splitLeaf(twoSideBySide(), "b", "c", "right");
    expect(leafIds(layout)).toEqual(["a", "b", "c"]);
    expect(leafRects(layout).map((r) => r.width)).toEqual([0.5, 0.25, 0.25]);
  });

  it("splitting the other way nests a column inside the row", () => {
    const layout = splitLeaf(twoSideBySide(), "b", "c", "bottom");
    const c = leafRects(layout).find((r) => r.id === "c");
    expect(c).toEqual({ id: "c", x: 0.5, y: 0.5, width: 0.5, height: 0.5 });
  });

  it("ignores an unknown target or a pane that is already there", () => {
    const layout = twoSideBySide();
    expect(splitLeaf(layout, "zzz", "c", "right")).toBe(layout);
    expect(splitLeaf(layout, "a", "b", "right")).toBe(layout);
  });

  it("gives every split its own id, even after panes move around", () => {
    let layout = splitLeaf(twoSideBySide(), "b", "c", "bottom");
    layout = moveLeaf(layout, "a", "c", "right");
    const splitCount = JSON.stringify(layout).match(/"kind":"split"/g)?.length ?? 0;
    const uniqueSplitIds = new Set(JSON.stringify(layout).match(/split-\d+/g));
    expect(uniqueSplitIds.size).toBe(splitCount);
  });
});

describe("removeLeaf", () => {
  it("gives the room back and unwraps a split left with one pane", () => {
    expect(removeLeaf(twoSideBySide(), "b")).toEqual(singleLeaf("a"));
  });

  it("shares the removed pane's room among the others in proportion", () => {
    const layout = removeLeaf(splitLeaf(twoSideBySide(), "b", "c", "right"), "a");
    expect(leafRects(layout!).map((r) => r.width)).toEqual([0.5, 0.5]);
  });

  it("returns null when the last pane goes", () => {
    expect(removeLeaf(singleLeaf("a"), "a")).toBeNull();
  });
});

describe("moveLeaf", () => {
  it("moves a pane to another side of its neighbour", () => {
    const layout = moveLeaf(twoSideBySide(), "a", "b", "bottom");
    expect(leafRects(layout).map((r) => [r.id, r.y])).toEqual([
      ["b", 0],
      ["a", 0.5],
    ]);
  });

  it("does nothing when dropped on itself or into the middle", () => {
    const layout = twoSideBySide();
    expect(moveLeaf(layout, "a", "a", "left")).toBe(layout);
    expect(moveLeaf(layout, "a", "b", "center")).toBe(layout);
  });
});

describe("resizeSplit", () => {
  it("moves the divider between two neighbours", () => {
    const layout = twoSideBySide();
    const [divider] = layoutDividers(layout);
    const resized = resizeSplit(layout, divider.splitId, 0, 0.7);
    expect(leafRects(resized).map((r) => r.width)).toEqual([0.7, expect.closeTo(0.3)]);
  });

  it("never lets a pane shrink below the smallest share", () => {
    const layout = twoSideBySide();
    const [divider] = layoutDividers(layout);
    const resized = resizeSplit(layout, divider.splitId, 0, 0.99);
    expect(leafRects(resized)[1].width).toBeCloseTo(0.1);
  });
});

describe("layoutDividers", () => {
  it("has one divider per pair of neighbours, at their boundary", () => {
    const layout = splitLeaf(twoSideBySide(), "b", "c", "bottom");
    const dividers = layoutDividers(layout);
    expect(dividers.map((d) => [d.direction, d.at])).toEqual([
      ["row", 0.5],
      ["column", 0.5],
    ]);
  });
});

describe("dropSideAt", () => {
  it("the outer quarters mean a side, the middle means into the pane", () => {
    expect(dropSideAt(0.1, 0.5)).toBe("left");
    expect(dropSideAt(0.9, 0.5)).toBe("right");
    expect(dropSideAt(0.5, 0.05)).toBe("top");
    expect(dropSideAt(0.5, 0.95)).toBe("bottom");
    expect(dropSideAt(0.5, 0.5)).toBe("center");
  });
});

describe("isLayoutNode", () => {
  it("accepts layouts and turns away damaged saved data", () => {
    expect(isLayoutNode(twoSideBySide())).toBe(true);
    expect(isLayoutNode({ kind: "split", id: "s", direction: "row", children: [], sizes: [] })).toBe(false);
    expect(isLayoutNode("leaf")).toBe(false);
  });
});
