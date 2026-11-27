/** Tests for openFiles.ts. Read them as a list of how tabs behave. */
import { describe, expect, it } from "vitest";
import { EMPTY_OPEN_FILES, OpenFilesState, activeFile, isDirty, openFilesReducer } from "./openFiles";

/** Helper: open several files in order, starting from no tabs. */
function openAll(...paths: string[]): OpenFilesState {
  return paths.reduce(
    (state, path) => openFilesReducer(state, { type: "opened", path, text: `text of ${path}` }),
    EMPTY_OPEN_FILES,
  );
}

describe("openFilesReducer", () => {
  it("opens a file in a new tab and shows it", () => {
    const state = openAll("/a.py");
    expect(state.files).toHaveLength(1);
    expect(state.activePath).toBe("/a.py");
  });

  it("re-opening a file brings its tab forward and keeps unsaved edits", () => {
    let state = openAll("/a.py", "/b.py");
    state = openFilesReducer(state, { type: "edited", path: "/a.py", text: "changed" });
    state = openFilesReducer(state, { type: "opened", path: "/a.py", text: "from disk" });
    expect(state.files).toHaveLength(2);
    expect(activeFile(state)?.text).toBe("changed");
  });

  it("an edit makes the file dirty and saving makes it clean", () => {
    let state = openAll("/a.py");
    state = openFilesReducer(state, { type: "edited", path: "/a.py", text: "new" });
    expect(isDirty(activeFile(state)!)).toBe(true);
    state = openFilesReducer(state, { type: "saved", path: "/a.py", text: "new" });
    expect(isDirty(activeFile(state)!)).toBe(false);
  });

  it("closing the front tab shows the tab to its right", () => {
    let state = openAll("/a.py", "/b.py", "/c.py");
    state = openFilesReducer(state, { type: "selected", path: "/b.py" });
    state = openFilesReducer(state, { type: "closed", path: "/b.py" });
    expect(state.activePath).toBe("/c.py");
  });

  it("closing the last tab shows the one to its left", () => {
    let state = openAll("/a.py", "/b.py");
    state = openFilesReducer(state, { type: "closed", path: "/b.py" });
    expect(state.activePath).toBe("/a.py");
  });

  it("closing the only tab leaves nothing open", () => {
    const state = openFilesReducer(openAll("/a.py"), { type: "closed", path: "/a.py" });
    expect(state).toEqual(EMPTY_OPEN_FILES);
  });
});
