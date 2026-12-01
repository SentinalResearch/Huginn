/**
 * `setup_check` module: colours the few kinds of Python words setup.py uses.
 *
 * setup.py is drawn, not edited, so a full tokenizer (Monaco's) would be far too much. Pure;
 * tested in journeyLines.test.ts.
 */

/** A piece of a line; `kind` is the design's class: k keyword, s string, n number, c comment. */
export interface CodePiece {
  text: string;
  kind: "" | "k" | "s" | "n" | "c";
}

/** Comment, string (perhaps still being typed), keyword, number: the mockup's own pattern. */
const WORDS = /(#.*$)|("[^"]*"?)|\b(or|and|not|import|from|def|return|None|True|False)\b|\b(\d+(?:\.\d+)?)\b/g;

/** Splits one line of Python into coloured pieces. */
export function highlight(code: string): CodePiece[] {
  const pieces: CodePiece[] = [];
  let end = 0;
  for (const match of code.matchAll(WORDS)) {
    if (match.index > end) pieces.push({ text: code.slice(end, match.index), kind: "" });
    pieces.push({ text: match[0], kind: match[1] ? "c" : match[2] ? "s" : match[3] ? "k" : "n" });
    end = match.index + match[0].length;
  }
  if (end < code.length) pieces.push({ text: code.slice(end), kind: "" });
  return pieces;
}
