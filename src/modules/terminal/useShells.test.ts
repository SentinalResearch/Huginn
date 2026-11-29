/** Tests for useShells.ts's pure parts. Read them as a list of how several shells behave. */
import { describe, expect, it } from "vitest";
import { leafIds, singleLeaf } from "../ui_kit";
import { ShellsState, addShellTo, closeShellIn } from "./useShells";

/** One shell, as the Terminal tab starts. */
const ONE: ShellsState = { layout: singleLeaf("t1"), focusedId: "t1", nextNumber: 2 };

describe("several shells", () => {
  it("a new terminal goes beside the one in use and becomes the one in use", () => {
    const state = addShellTo(ONE, "right");
    expect(leafIds(state.layout)).toEqual(["t1", "t2"]);
    expect(state.focusedId).toBe("t2");
  });

  it("closing the shell in use hands the commands to another shell", () => {
    const state = closeShellIn(addShellTo(ONE, "right"), "t2");
    expect(leafIds(state.layout)).toEqual(["t1"]);
    expect(state.focusedId).toBe("t1");
  });

  it("closing the last shell starts a fresh one with a new number", () => {
    const state = closeShellIn(ONE, "t1");
    expect(leafIds(state.layout)).toEqual(["t2"]);
    expect(state.focusedId).toBe("t2");
  });
});
