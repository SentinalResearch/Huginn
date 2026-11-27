/** Tests for markers.ts. They also show which marker each kind of change gets. */
import { describe, expect, it } from "vitest";
import { FOLDER_MARKER, markerFor } from "./markers";
import type { FileStatus } from "./api";

const statuses: FileStatus[] = [
  { path: "/p/src/app.py", status: "modified" },
  { path: "/p/notes.md", status: "new" },
];

describe("markerFor", () => {
  it("gives a changed file its letter", () => {
    expect(markerFor("/p/src/app.py", false, statuses)).toBe("M");
    expect(markerFor("/p/notes.md", false, statuses)).toBe("U");
  });

  it("gives an unchanged file no marker", () => {
    expect(markerFor("/p/src/other.py", false, statuses)).toBe("");
  });

  it("marks a folder that holds a change", () => {
    expect(markerFor("/p/src", true, statuses)).toBe(FOLDER_MARKER);
  });

  it("does not mark a folder whose name only starts the same", () => {
    expect(markerFor("/p/sr", true, statuses)).toBe("");
  });
});
