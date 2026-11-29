/** Tests for convert.ts: LSP shapes into Monaco shapes, one example per conversion. */
import { describe, expect, it } from "vitest";
import {
  applyTextEdits,
  completionKindName,
  editsByUri,
  hoverMarkdown,
  pathToUri,
  symbolKind,
  toEditorRange,
  toLocations,
  toLspPosition,
  toMarker,
  uriToPath,
} from "./convert";

const RANGE = { start: { line: 0, character: 4 }, end: { line: 0, character: 7 } };

describe("positions and ranges", () => {
  it("LSP counts from 0, Monaco from 1", () => {
    expect(toEditorRange(RANGE)).toEqual({ startLineNumber: 1, startColumn: 5, endLineNumber: 1, endColumn: 8 });
    expect(toLspPosition(3, 1)).toEqual({ line: 2, character: 0 });
  });
});

describe("hover and definitions", () => {
  it("turns every hover form into Markdown", () => {
    expect(hoverMarkdown({ contents: { kind: "markdown", value: "**x**: int" } })).toEqual(["**x**: int"]);
    expect(hoverMarkdown({ contents: [{ language: "python", value: "def f()" }, ""] })).toEqual(["```python\ndef f()\n```"]);
    expect(hoverMarkdown(null)).toEqual([]);
  });

  it("reads definition answers as a list of locations", () => {
    const location = { uri: "file:///p/a.py", range: RANGE };
    expect(toLocations(location)).toEqual([location]);
    expect(toLocations([{ targetUri: "file:///p/a.py", targetRange: RANGE, targetSelectionRange: RANGE }])).toEqual([location]);
    expect(toLocations(null)).toEqual([]);
  });
});

describe("diagnostics and kinds", () => {
  it("makes a marker with a severity name and a text code", () => {
    const marker = toMarker({ range: RANGE, severity: 2, message: "unused", code: "reportUnusedVariable", tags: [1] });
    expect(marker).toMatchObject({ severity: "Warning", message: "unused", code: "reportUnusedVariable", tags: [1], startColumn: 5 });
    expect(toMarker({ range: RANGE, message: "no severity" }).severity).toBe("Error");
  });

  it("maps kinds by name and symbol kinds by one", () => {
    expect(completionKindName(2)).toBe("Method");
    expect(completionKindName(6)).toBe("Variable");
    expect(completionKindName(undefined)).toBe("Text");
    expect(symbolKind(12)).toBe(11); // Function
  });
});

describe("applyTextEdits", () => {
  it("applies several edits from the end, so positions stay right", () => {
    const text = "def add(a):\n    return add(a)\n";
    const edits = [
      { range: { start: { line: 0, character: 4 }, end: { line: 0, character: 7 } }, newText: "plus" },
      { range: { start: { line: 1, character: 11 }, end: { line: 1, character: 14 } }, newText: "plus" },
    ];
    expect(applyTextEdits(text, edits)).toBe("def plus(a):\n    return plus(a)\n");
  });
});

describe("editsByUri", () => {
  it("reads both forms of a workspace edit", () => {
    const edit = { range: RANGE, newText: "plus" };
    expect(editsByUri({ changes: { "file:///a.py": [edit] } })).toEqual({ "file:///a.py": [edit] });
    expect(editsByUri({ documentChanges: [{ textDocument: { uri: "file:///b.py", version: null }, edits: [edit] }] })).toEqual({ "file:///b.py": [edit] });
    expect(editsByUri(null)).toEqual({});
  });
});

describe("file URIs", () => {
  it("round-trips a path with a space", () => {
    expect(pathToUri("/Users/me/my project/a.py")).toBe("file:///Users/me/my%20project/a.py");
    expect(uriToPath("file:///Users/me/my%20project/a.py")).toBe("/Users/me/my project/a.py");
  });
});
