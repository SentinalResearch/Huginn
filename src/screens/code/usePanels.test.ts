/** Tests for the pure rules in usePanels.ts: the Terminal's height and "Just the code". */
import { describe, expect, it } from "vitest";
import { TERMINAL_MIN_HEIGHT, clampTerminalHeight, focusPanels } from "./usePanels";

describe("clampTerminalHeight", () => {
  it("keeps a height that fits", () => {
    expect(clampTerminalHeight(300, 900)).toBe(300);
  });

  it("never goes below the shortest panel", () => {
    expect(clampTerminalHeight(20, 900)).toBe(TERMINAL_MIN_HEIGHT);
  });

  it("leaves room above for the header and some code", () => {
    expect(clampTerminalHeight(2000, 900)).toBe(740);
  });

  it("rounds to whole pixels", () => {
    expect(clampTerminalHeight(250.6, 900)).toBe(251);
  });
});

describe("focusPanels", () => {
  const none = { files: false, terminal: false, mentor: false };
  const two = { files: true, terminal: false, mentor: true };

  it("closes every open panel, then brings the same ones back", () => {
    const closed = focusPanels(two, none);
    expect(closed.panels).toEqual(none);
    expect(focusPanels(closed.panels, closed.remembered).panels).toEqual(two);
  });
});
