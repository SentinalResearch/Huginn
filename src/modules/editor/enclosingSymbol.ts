/**
 * `editor` module: finds the Python function or class the cursor is in, for the header's search box above
 * the code ("project › habits.py › add_checkin").
 *
 * Pure function with no Monaco or React imports, tested in enclosingSymbol.test.ts. Used by the
 * Code screen's file tabs. It reads indentation only, like a person would, instead of parsing
 * Python: good enough for a breadcrumb, and simple to follow.
 */

/** A `def` or `class` line: optional `async`, the keyword, then the name. */
const DEFINITION = /^\s*(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/;

/** Number of leading spaces (a tab counts as 4, the Python convention). */
function indentOf(line: string): number {
  let width = 0;
  for (const char of line) {
    if (char === " ") width += 1;
    else if (char === "\t") width += 4;
    else break;
  }
  return width;
}

/** True for lines that say nothing about structure: empty, or only a comment. */
function isQuiet(line: string): boolean {
  const trimmed = line.trim();
  return trimmed === "" || trimmed.startsWith("#");
}

/**
 * Returns the name of the nearest `def` or `class` that contains line `cursorLine` of `text`,
 * or null when the cursor is at the top level of the file.
 *
 * Inputs: the whole file text and a 1-based line number (out-of-range numbers are clamped).
 * How: walk up from the cursor. A definition counts when it is the cursor's own line or is
 * indented less than everything seen so far; a plain statement at indent 0 means we are at the
 * top level. No errors, no side effects.
 */
export function enclosingSymbol(text: string, cursorLine: number): string | null {
  const lines = text.split("\n");
  const start = Math.min(Math.max(cursorLine, 1), lines.length) - 1;
  // The indent a container must be smaller than. A blank cursor line could belong to anything.
  let limit = isQuiet(lines[start]) ? Infinity : indentOf(lines[start]);

  for (let i = start; i >= 0; i--) {
    const line = lines[i];
    if (isQuiet(line)) continue;
    const indent = indentOf(line);
    const definition = DEFINITION.exec(line);
    if (definition && (i === start || indent < limit)) return definition[1];
    if (indent < limit) limit = indent;
    if (limit === 0) return null;
  }
  return null;
}
