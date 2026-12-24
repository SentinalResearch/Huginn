/** Tests for screenLines.ts: whole lines from wrapped rows, and characters back to cells. */
import { expect, it } from "vitest";
import { RowSource, cellRuns, lineAt } from "./screenLines";

/** A stand-in buffer, 10 cells wide. A row starting with ">" continues the one before; 你 takes two cells. */
function bufferOf(rows: string[]): RowSource {
  const lines = rows.map((row) => {
    const isWrapped = row.startsWith(">");
    const cells = [...(isWrapped ? row.slice(1) : row)].flatMap((c) => (c === "你" ? [{ c, w: 2 }, { c: "", w: 0 }] : [{ c, w: 1 }]));
    while (cells.length < 10) cells.push({ c: "", w: 1 });
    return { isWrapped, length: 10, getCell: (i: number) => ({ getChars: () => cells[i].c, getWidth: () => cells[i].w }) };
  });
  return { length: lines.length, getLine: (i: number) => lines[i] } as unknown as RowSource;
}

it("joins the rows of a wrapped line, from any of them", () => {
  const buffer = bufferOf(["first", "habits.py:", ">16: wrong", "last"]);
  for (const row of [1, 2]) expect(lineAt(buffer, row)).toMatchObject({ text: "habits.py:16: wrong", firstRow: 1, lastRow: 2 });
});

it("finds the cells of a part that crosses the edge", () => {
  const line = lineAt(bufferOf(["habits.py:", ">16: wrong"]), 0);
  expect(cellRuns(line, 0, 12)).toEqual([{ row: 0, column: 0, width: 10 }, { row: 1, column: 0, width: 2 }]);
});

it("counts two-cell characters as two", () => {
  const line = lineAt(bufferOf(["你 x"]), 0);
  expect(line.text).toBe("你 x");
  expect(cellRuns(line, 0, 1)).toEqual([{ row: 0, column: 0, width: 2 }]);
  expect(cellRuns(line, 2, 3)).toEqual([{ row: 0, column: 3, width: 1 }]);
});
