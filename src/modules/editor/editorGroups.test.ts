/** Tests for editorGroups.ts. Read them as a list of how side-by-side editors behave. */
import { describe, expect, it } from "vitest";
import { leafIds, leafRects } from "../ui_kit";
import {
  EMPTY_EDITOR_GROUPS,
  EditorGroupsAction,
  EditorGroupsState,
  editorGroupsReducer,
  focusedGroup,
  groupsShowing,
  openPaths,
  restoreGroups,
} from "./editorGroups";

/** Helper: apply actions in order, starting from one empty group. */
function run(...actions: EditorGroupsAction[]): EditorGroupsState {
  return actions.reduce(editorGroupsReducer, EMPTY_EDITOR_GROUPS);
}

describe("one group", () => {
  it("opens files as tabs in the focused group", () => {
    const state = run({ type: "opened", path: "/a.py" }, { type: "opened", path: "/b.py" });
    expect(focusedGroup(state)).toEqual({ id: "g1", paths: ["/a.py", "/b.py"], activePath: "/b.py" });
  });

  it("closing the last tab keeps the only group, empty", () => {
    const state = run({ type: "opened", path: "/a.py" }, { type: "closed", path: "/a.py" });
    expect(leafIds(state.layout)).toEqual(["g1"]);
    expect(focusedGroup(state).activePath).toBeNull();
  });
});

describe("splitting", () => {
  it("split right opens a second group with the same file, and focuses it", () => {
    const state = run({ type: "opened", path: "/a.py" }, { type: "split", side: "right" });
    expect(leafIds(state.layout)).toEqual(["g1", "g2"]);
    expect(state.focusedId).toBe("g2");
    expect(groupsShowing(state, "/a.py")).toBe(2);
  });

  it("a file opened now goes into the focused group only", () => {
    const state = run({ type: "opened", path: "/a.py" }, { type: "split", side: "right" }, { type: "opened", path: "/b.py" });
    expect(state.groups.g1.paths).toEqual(["/a.py"]);
    expect(state.groups.g2.paths).toEqual(["/a.py", "/b.py"]);
    expect(openPaths(state)).toEqual(["/a.py", "/b.py"]);
  });

  it("split down puts the new group underneath", () => {
    const state = run({ type: "opened", path: "/a.py" }, { type: "split", side: "bottom" });
    expect(leafRects(state.layout).map((r) => [r.id, r.y])).toEqual([
      ["g1", 0],
      ["g2", 0.5],
    ]);
  });

  it("a group whose last tab closes goes away, and the focus moves on", () => {
    const state = run({ type: "opened", path: "/a.py" }, { type: "split", side: "right" }, { type: "closed", path: "/a.py" });
    expect(leafIds(state.layout)).toEqual(["g1"]);
    expect(state.focusedId).toBe("g1");
    expect(groupsShowing(state, "/a.py")).toBe(1);
  });

  it("closedEverywhere closes a file in every group (for a deleted file)", () => {
    const state = run({ type: "opened", path: "/a.py" }, { type: "opened", path: "/b.py" }, { type: "split", side: "right" }, {
      type: "closedEverywhere",
      path: "/b.py",
    });
    expect(openPaths(state)).toEqual(["/a.py"]);
  });
});

describe("dragging a tab", () => {
  const twoFiles = (): EditorGroupsState => run({ type: "opened", path: "/a.py" }, { type: "opened", path: "/b.py" });

  it("onto the right edge of its own group: the tab gets a new group there", () => {
    const state = editorGroupsReducer(twoFiles(), { type: "moved", path: "/b.py", fromGroupId: "g1", toGroupId: "g1", side: "right" });
    expect(state.groups.g1.paths).toEqual(["/a.py"]);
    expect(state.groups.g2.paths).toEqual(["/b.py"]);
    expect(state.focusedId).toBe("g2");
  });

  it("into the middle of another group: the tab moves there, and an emptied group goes", () => {
    let state = editorGroupsReducer(twoFiles(), { type: "moved", path: "/b.py", fromGroupId: "g1", toGroupId: "g1", side: "right" });
    state = editorGroupsReducer(state, { type: "moved", path: "/b.py", fromGroupId: "g2", toGroupId: "g1", side: "center" });
    expect(leafIds(state.layout)).toEqual(["g1"]);
    expect(state.groups.g1).toEqual({ id: "g1", paths: ["/a.py", "/b.py"], activePath: "/b.py" });
  });

  it("a group's only tab dropped on its own edge stays put", () => {
    const state = run({ type: "opened", path: "/a.py" });
    expect(editorGroupsReducer(state, { type: "moved", path: "/a.py", fromGroupId: "g1", toGroupId: "g1", side: "left" })).toBe(state);
  });
});

describe("restoreGroups", () => {
  it("drops tabs of files that could not be reopened", () => {
    const saved = run({ type: "opened", path: "/a.py" }, { type: "split", side: "right" }, { type: "opened", path: "/gone.py" });
    const state = restoreGroups(saved, ["/a.py"]);
    expect(state.groups.g2.paths).toEqual(["/a.py"]);
    expect(state.groups.g2.activePath).toBe("/a.py");
  });

  it("a damaged or missing save becomes one group with every open file", () => {
    const state = restoreGroups({ nonsense: true }, ["/a.py", "/b.py"]);
    expect(leafIds(state.layout)).toEqual(["g1"]);
    expect(state.groups.g1.paths).toEqual(["/a.py", "/b.py"]);
  });
});

describe("restoreGroups and stray files", () => {
  it("an open file that no saved group shows joins the focused group", () => {
    const saved = run({ type: "opened", path: "/a.py" });
    expect(restoreGroups(saved, ["/a.py", "/new.py"]).groups.g1.paths).toEqual(["/a.py", "/new.py"]);
  });
});
