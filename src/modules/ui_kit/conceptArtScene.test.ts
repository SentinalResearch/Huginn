/**
 * Tests for the concept art layout (conceptArtScene.ts): what one cycle contains.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_MILESTONE_NAMES, LINE_HEIGHT, buildScene, easeOut } from "./conceptArtScene";

describe("buildScene", () => {
  it("is the same for the same cycle and different for the next", () => {
    expect(buildScene(1200, 800, 0)).toEqual(buildScene(1200, 800, 0));
    expect(buildScene(1200, 800, 1)).not.toEqual(buildScene(1200, 800, 0));
  });

  it("fills two thirds of the height with rows and places four rings on the right", () => {
    const scene = buildScene(1200, 800, 0);
    expect(scene.rows.length).toBe(Math.floor((800 * 0.66 - 56) / LINE_HEIGHT));
    expect(scene.rings).toHaveLength(4);
    expect(scene.rings.every((ring) => ring.x === 960)).toBe(true);
  });

  it("names the rings as asked, or with the Start screen's generic names", () => {
    expect(buildScene(1200, 800, 0).rings.map((ring) => ring.name)).toEqual(DEFAULT_MILESTONE_NAMES);
    const names = ["Python", "Checks", "Models", "Your Mentor"];
    expect(buildScene(1200, 800, 0, names).rings.map((ring) => ring.name)).toEqual(names);
  });

  it("links four typed lines to the rings, and rings fill in order while typing", () => {
    const scene = buildScene(1200, 800, 0);
    expect(scene.links).toHaveLength(4);
    const fillTimes = scene.rings.map((ring) => ring.at);
    expect([...fillTimes].sort((a, b) => a - b)).toEqual(fillTimes);
    expect(fillTimes[3]).toBeLessThan(scene.length);
  });
});

describe("easeOut", () => {
  it("clamps to 0..1", () => {
    expect(easeOut(-1)).toBe(0);
    expect(easeOut(2)).toBe(1);
  });
});
