/**
 * `editor` module: which lines of a file changed since the last commit, for the gutter marks
 * (mockup: `.gadd` green bar for added lines, `.gmod` amber bar for modified ones).
 *
 * Pure function, tested in lineChanges.test.ts. CodeEditor.tsx turns the result into Monaco
 * decorations. The caller supplies the committed text ("base"); this file only compares.
 *
 * How it compares: first drop the lines both versions share at the start and the end (most
 * edits are in one place, so what is left is small), then run a classic longest-common-
 * subsequence table on the middle. A run of new lines with no removed lines next to it is
 * "added"; new lines that replace removed ones are "modified", the way most editors show it.
 */

/** Which lines (1-based, in the current text) to mark. */
export interface LineChanges {
  added: number[];
  modified: number[];
}

/**
 * The comparison table grows with (changed old lines × changed new lines). Above this many
 * cells we give up and show no marks, so typing in a huge file never stalls the editor.
 */
const MAX_TABLE_CELLS = 2_000_000;

/** No marks. */
const NONE: LineChanges = { added: [], modified: [] };

/**
 * Compares `base` (the committed text) with `current` (the text in the editor).
 * Returns the added and modified line numbers of `current`. No errors, no side effects.
 */
export function lineChanges(base: string, current: string): LineChanges {
  if (base === current) return NONE;
  const oldLines = base === "" ? [] : base.split("\n");
  const newLines = current.split("\n");

  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) start++;
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (oldEnd > start && newEnd > start && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }

  const oldMiddle = oldLines.slice(start, oldEnd);
  const newMiddle = newLines.slice(start, newEnd);
  if (oldMiddle.length * newMiddle.length > MAX_TABLE_CELLS) return NONE;
  return classify(oldMiddle, newMiddle, start);
}

/**
 * Walks the common-subsequence table and sorts each unmatched new line into added or modified.
 * `offset` is how many identical lines were trimmed from the top, to turn indexes into line numbers.
 */
function classify(oldLines: string[], newLines: string[], offset: number): LineChanges {
  const table = commonLengths(oldLines, newLines);
  const result: LineChanges = { added: [], modified: [] };
  // One "hunk" is a run of removed and inserted lines between two matching lines.
  let inserted: number[] = [];
  let removedCount = 0;
  const closeHunk = () => {
    (removedCount > 0 ? result.modified : result.added).push(...inserted);
    inserted = [];
    removedCount = 0;
  };

  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      closeHunk();
      i++;
      j++;
    } else if (j < newLines.length && (i === oldLines.length || table[i][j + 1] >= table[i + 1][j])) {
      inserted.push(offset + j + 1);
      j++;
    } else {
      removedCount++;
      i++;
    }
  }
  closeHunk();
  return result;
}

/** table[i][j] = length of the longest common subsequence of oldLines[i..] and newLines[j..]. */
function commonLengths(oldLines: string[], newLines: string[]): number[][] {
  const table = Array.from({ length: oldLines.length + 1 }, () => new Array<number>(newLines.length + 1).fill(0));
  for (let i = oldLines.length - 1; i >= 0; i--) {
    for (let j = newLines.length - 1; j >= 0; j--) {
      table[i][j] = oldLines[i] === newLines[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  return table;
}
