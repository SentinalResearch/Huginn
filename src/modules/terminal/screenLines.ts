/**
 * `terminal` module: reads whole lines from the terminal's screen, and turns positions in their
 * text back into screen cells.
 *
 * Two things make this more than "take row n": a long line is wrapped over several rows, and
 * some characters (emoji, Chinese) take two cells. Reads xterm.js's buffer; used by
 * screenMarks.ts. Tested in screenLines.test.ts with a small stand-in for the buffer.
 */
import type { IBuffer } from "@xterm/xterm";

/** One whole line of output, with the screen cell of each of its characters. */
export interface ScreenLine {
  text: string;
  /** The first and last buffer rows it covers (0-based, counted from the top of the scrollback). */
  firstRow: number;
  lastRow: number;
  /** Where each character of `text` is: row as above, 0-based column, and how many cells it takes. */
  cells: { row: number; column: number; width: number }[];
}

/** A run of cells within one row. */
export interface CellRun {
  row: number;
  column: number;
  width: number;
}

/** The parts of the buffer that are read; the real one, or a stand-in in tests. */
export type RowSource = Pick<IBuffer, "getLine" | "length">;

/** The whole line that `row` is part of. */
export function lineAt(buffer: RowSource, row: number): ScreenLine {
  let firstRow = row;
  while (firstRow > 0 && buffer.getLine(firstRow)?.isWrapped) firstRow--;
  let lastRow = row;
  while (lastRow + 1 < buffer.length && buffer.getLine(lastRow + 1)?.isWrapped) lastRow++;

  let text = "";
  const cells: ScreenLine["cells"] = [];
  for (let current = firstRow; current <= lastRow; current++) {
    const line = buffer.getLine(current);
    for (let column = 0; line && column < line.length; column++) {
      const cell = line.getCell(column);
      const width = cell?.getWidth() ?? 1;
      if (width === 0) continue; // The second half of a two-cell character.
      const characters = cell?.getChars() || " ";
      text += characters;
      // An emoji can be several JavaScript characters in one cell; each points at that cell.
      for (let i = 0; i < characters.length; i++) cells.push({ row: current, column, width });
    }
  }
  return { text: text.trimEnd(), firstRow, lastRow, cells };
}

/** The cells of `line`'s characters from `start` up to `end` (not included): one run per row. */
export function cellRuns(line: ScreenLine, start: number, end: number): CellRun[] {
  const runs: CellRun[] = [];
  for (const cell of line.cells.slice(start, end)) {
    const last = runs[runs.length - 1];
    if (last?.row === cell.row) last.width = cell.column + cell.width - last.column;
    else runs.push({ ...cell });
  }
  return runs;
}
