/**
 * Map screen: colours one line of Python for the function view, with the design's classes
 * (`.k` keyword, `.s` string, `.n` number, `.c` comment).
 *
 * Why not Monaco: the function view shows a few short lines as plain text beside notes, and a
 * whole editor per line would be heavy. This tiny tokenizer covers what a learner's code needs;
 * anything it does not know stays plain text, which is always safe. Pure; tested in
 * highlight.test.ts.
 */

/** A piece of a line and how to colour it ("" for plain text). */
export interface Token {
  text: string;
  kind: "" | "k" | "s" | "n" | "c";
}

/** Python's keywords, plus the constants that read like keywords. */
const KEYWORDS = new Set(
  "and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield None True False".split(" "),
);

/**
 * One pattern per token kind, tried in this order at each position: comment, string, number,
 * word, anything else. Strings allow an f/r/b prefix and escaped quotes; an unclosed string
 * runs to the end of the line, as it would look while being typed.
 */
const TOKEN = /(#.*$)|([rRbBfFuU]{0,2}(?:"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?))|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_]\w*)|(\s+|.)/g;

/** Splits `line` into coloured tokens. Joining the texts gives back the line exactly. */
export function highlightPython(line: string): Token[] {
  const tokens: Token[] = [];
  for (const match of line.matchAll(TOKEN)) {
    const [text, comment, string, number, word] = match;
    const kind: Token["kind"] = comment ? "c" : string ? "s" : number ? "n" : word && KEYWORDS.has(word) ? "k" : "";
    const last = tokens[tokens.length - 1];
    // Merge plain neighbours so the markup stays small.
    if (kind === "" && last?.kind === "") last.text += text;
    else tokens.push({ text, kind });
  }
  return tokens;
}
