/**
 * Concept art (ui_kit): the layout of one cycle (rows of tokens, milestone rings, links).
 *
 * Drawn behind the Start screen and the Setup check's arrival view, each with its own four
 * milestone names. Pure: no canvas, no DOM. conceptArt.ts builds a scene for each cycle and conceptArtDraw.ts
 * draws it at a moment in time. Ported number for number from the `Art` script in
 * docs/design/mentor-editor.html; tested in conceptArtScene.test.ts.
 */

/** Line height, token height, gap between tokens and the width of one "character", in CSS px. */
export const LINE_HEIGHT = 28;
export const TOKEN_HEIGHT = 10;
const TOKEN_GAP = 8;
const CHAR_WIDTH = 13;
/** One indent level, in px. */
const INDENT = 32;
/** Milliseconds of typing per px of token width, and the pause after each token. */
export const TYPE_MS_PER_PX = 4.2;
const TOKEN_PAUSE_MS = 60;
/** The art runs at 60% of real time, which reads as calm rather than busy. */
export const TIME_SCALE = 0.6;
/** Drawn when the animation does not run: everything typed and filled. */
export const STILL_EXTRA_MS = 2000;
/** Generic milestone names (art only), the Start screen's. Any four names may be passed instead. */
export const DEFAULT_MILESTONE_NAMES = ["Make it run", "Make it useful", "Make it yours", "Tests and README"];

/** Syntax role of a token: keyword, string, number, name or comment. Sets its colour. */
export type TokenKind = "kw" | "str" | "num" | "id" | "cm";
/** One word-shaped bar: where it starts (px), how wide (px), and when it starts typing (ms). */
export interface Token { x: number; width: number; kind: TokenKind; at: number }
/** One line of the fake program: its baseline y, indented start x, tokens, and right end x. */
export interface Row { y: number; x: number; tokens: Token[]; end: number }
/** One milestone ring on the right, and when it starts filling (ms). */
export interface Ring { name: string; x: number; y: number; at: number; radius: number }
/** A mentor highlight on a row and the dotted curve to its ring, starting at `at` (ms). */
export interface Link { row: Row; ring: Ring; at: number }
/** One full cycle of the art. `length` is when typing is over (ms of art time). */
export interface Scene { rows: Row[]; rings: Ring[]; links: Link[]; length: number }

/** Eases 0..1 out (fast start, soft stop); values outside 0..1 are clamped. */
export const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/** Tiny seeded random (Park-Miller), so each cycle differs but is stable within a cycle. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/**
 * Lays out one cycle: rows of tokens with typing times, four rings and the mentor's links.
 * `names` labels the four rings (the Setup check's arrival uses its four stops).
 */
export function buildScene(width: number, height: number, cycle: number, names: string[] = DEFAULT_MILESTONE_NAMES): Scene {
  const random = seededRandom(11 + cycle * 97);
  const x0 = Math.max(48, width * 0.08);
  const top = 56;
  const rowCount = Math.floor((height * 0.66 - top) / LINE_HEIGHT);
  const rows: Row[] = [];
  let indent = 0;
  let at = 0;
  for (let i = 0; i < rowCount; i++) {
    const y = top + i * LINE_HEIGHT;
    // Random draws stay in the mockup's order, so the art matches it exactly.
    if (random() < 0.14 && i > 0) {
      rows.push({ y, x: x0, tokens: [], end: x0 }); // a blank line ends the block
      indent = 0;
      continue;
    }
    const kind = random();
    const tokens = rowTokens(kind < 0.18, random);
    let x = x0 + indent * INDENT;
    for (const token of tokens) {
      token.x = x;
      token.at = at;
      at += token.width * TYPE_MS_PER_PX + TOKEN_PAUSE_MS;
      x += token.width + TOKEN_GAP;
    }
    rows.push({ y, x: x0 + indent * INDENT, tokens, end: x });
    // A keyword line (def, for, if) opens a block; otherwise sometimes step back out.
    indent = kind < 0.18 ? Math.min(3, indent + 1) : random() < 0.25 ? Math.max(0, indent - 1) : indent;
  }
  const rings = names.slice(0, 4).map((name, i) => ({ name, x: width * 0.8, y: top + 40 + i * (height * 0.13), at: (at * (i + 1)) / 4.2, radius: 10 }));
  return { rows, rings, links: mentorLinks(rows, rings), length: at + 1800 };
}

/** The tokens of one line: maybe a keyword, two to five words, maybe a comment. */
function rowTokens(startsWithKeyword: boolean, random: () => number): Token[] {
  const tokens: Token[] = [];
  const token = (width: number, kind: TokenKind): Token => ({ x: 0, at: 0, width, kind });
  if (startsWithKeyword) tokens.push(token(CHAR_WIDTH * 3, "kw"));
  const count = 2 + Math.floor(random() * 4);
  for (let j = 0; j < count; j++) {
    const pick = random();
    const kind: TokenKind = pick < 0.12 ? "str" : pick < 0.2 ? "num" : "id";
    tokens.push(token(CHAR_WIDTH * (2 + Math.floor(random() * 8)), kind));
  }
  if (random() < 0.12) tokens.push(token(CHAR_WIDTH * (8 + Math.floor(random() * 10)), "cm"));
  return tokens;
}

/** The mentor marks four well-spread, longer lines, each linked to one milestone. */
function mentorLinks(rows: Row[], rings: Ring[]): Link[] {
  const full = rows.filter((row) => row.tokens.length > 2);
  const links: Link[] = [];
  for (let i = 0; i < 4; i++) {
    const row = full[Math.floor(((i + 0.5) * full.length) / 4)];
    if (!row) continue;
    const last = row.tokens[row.tokens.length - 1];
    links.push({ row, ring: rings[i], at: last.at + last.width * TYPE_MS_PER_PX + 300 });
  }
  return links;
}
