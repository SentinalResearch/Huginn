/** Tests for navigationHistory.ts. Read them as a list of how Back and Forward behave. */
import { describe, expect, it } from "vitest";
import { CodePlace, EMPTY_HISTORY, NavigationHistory, canGoBack, canGoForward, forgetFile, recordPlace, stepHistory } from "./navigationHistory";

/** A place at a line of a file, column 1. */
function at(path: string, line: number): CodePlace {
  return { path, line, column: 1 };
}

/** Helper: record places in order. */
function visit(...places: CodePlace[]): NavigationHistory {
  return places.reduce(recordPlace, EMPTY_HISTORY);
}

describe("recordPlace", () => {
  it("small moves update the current place instead of adding places", () => {
    const history = visit(at("/a.py", 1), at("/a.py", 2), at("/a.py", 5));
    expect(history.places).toEqual([at("/a.py", 5)]);
    expect(canGoBack(history)).toBe(false);
  });

  it("another file or a big jump adds a place", () => {
    const history = visit(at("/a.py", 1), at("/a.py", 40), at("/b.py", 3));
    expect(history.places.map((p) => `${p.path}:${p.line}`)).toEqual(["/a.py:1", "/a.py:40", "/b.py:3"]);
  });

  it("going somewhere new after Back drops the places ahead, like a browser", () => {
    const back = stepHistory(visit(at("/a.py", 1), at("/b.py", 1), at("/c.py", 1)), -1)!.history;
    const history = recordPlace(back, at("/d.py", 1));
    expect(history.places.map((p) => p.path)).toEqual(["/a.py", "/b.py", "/d.py"]);
    expect(canGoForward(history)).toBe(false);
  });
});

describe("stepHistory", () => {
  it("Back then Forward returns to the same places", () => {
    const history = visit(at("/a.py", 1), at("/b.py", 7));
    const back = stepHistory(history, -1)!;
    expect(back.place).toEqual(at("/a.py", 1));
    expect(canGoForward(back.history)).toBe(true);
    const forward = stepHistory(back.history, 1)!;
    expect(forward.place).toEqual(at("/b.py", 7));
  });

  it("landing on the place Back showed does not add a place", () => {
    const back = stepHistory(visit(at("/a.py", 1), at("/b.py", 7)), -1)!;
    // The editor then reports its cursor at that place, which counts as a small move.
    const history = recordPlace(back.history, back.place);
    expect(history.places).toHaveLength(2);
    expect(canGoForward(history)).toBe(true);
  });

  it("returns null at either end", () => {
    expect(stepHistory(visit(at("/a.py", 1)), -1)).toBeNull();
    expect(stepHistory(EMPTY_HISTORY, 1)).toBeNull();
  });
});

describe("forgetFile", () => {
  it("drops a deleted file's places and keeps the position", () => {
    const history = forgetFile(visit(at("/a.py", 1), at("/gone.py", 1), at("/b.py", 1)), "/gone.py");
    expect(history.places.map((p) => p.path)).toEqual(["/a.py", "/b.py"]);
    expect(history.index).toBe(1);
  });
});
