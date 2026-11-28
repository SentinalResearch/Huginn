/** Tests for menuPosition.ts. They also show where the menu lands in each case. */
import { describe, expect, it } from "vitest";
import { placeMenu } from "./menuPosition";

const window800 = { width: 800, height: 600 };
const menu = { width: 200, height: 300 };

describe("placeMenu", () => {
  it("opens down and right of the pointer when there is room", () => {
    expect(placeMenu({ x: 100, y: 100, ...menu }, window800)).toEqual({ left: 100, top: 100 });
  });

  it("flips upward near the bottom edge", () => {
    expect(placeMenu({ x: 100, y: 500, ...menu }, window800)).toEqual({ left: 100, top: 200 });
  });

  it("flips leftward near the right edge", () => {
    expect(placeMenu({ x: 700, y: 100, ...menu }, window800)).toEqual({ left: 500, top: 100 });
  });

  it("stays inside a window too short to flip into", () => {
    expect(placeMenu({ x: 100, y: 200, ...menu }, { width: 800, height: 320 })).toEqual({ left: 100, top: 8 });
  });
});
