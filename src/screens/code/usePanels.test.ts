/** Tests for the Terminal height rule in usePanels.ts: how far the panel can be dragged. */
import { describe, expect, it } from "vitest";
import { TERMINAL_MIN_HEIGHT, clampTerminalHeight } from "./usePanels";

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
