/**
 * `prompts` module: making text fit a model's context window.
 *
 * A context window is the most tokens a model can hold, question and answer together. Local
 * servers often keep it small (Ollama: 4,096 tokens on a machine with little GPU memory) and
 * refuse a longer question outright, so everything we send is measured and cut first.
 *
 * Pure functions only; tested in budget.test.ts.
 */

/** Longest run of letters counted as one token. Common words are one token; long names are split. */
const LETTERS_PER_TOKEN = 5;

/**
 * One match per estimated token: a run of up to LETTERS_PER_TOKEN letters, one digit, a run of
 * spaces or line breaks (single spaces are part of the next word), or any other character.
 */
const TOKEN = new RegExp(`[A-Za-z]{1,${LETTERS_PER_TOKEN}}|[0-9]|\\n+| {2,}|\\t+|[^\\sA-Za-z0-9]`, "gu");

/**
 * About how many tokens `text` is, on the high side.
 *
 * Counting characters is not good enough here: English is about 4 characters per token, but code
 * full of numbers and brackets is about 2, and guessing too low means the server refuses.
 */
export function estimateTokens(text: string): number {
  return text.match(TOKEN)?.length ?? 0;
}

/** Added when the end of a text was cut, so the model knows there is more. */
const CUT_NOTE = "… (the rest is not shown)";

/**
 * The start of `text`, whole lines only, in at most `maxTokens`. Returns `text` itself when it
 * fits, and "" when there is no room for even one line.
 */
export function cutToTokens(text: string, maxTokens: number): string {
  if (estimateTokens(text) <= maxTokens) return text;
  let room = maxTokens - estimateTokens(CUT_NOTE);
  const kept: string[] = [];
  for (const line of text.split("\n")) {
    room -= estimateTokens(line) + 1;
    if (room < 0) break;
    kept.push(line);
  }
  return kept.length ? `${kept.join("\n")}\n${CUT_NOTE}` : "";
}

/**
 * The part of a numbered file around one line, in at most `maxTokens`: the window grows from
 * that line in both directions, so the code the person is looking at is always in it.
 *
 * @param lines The file's lines, already numbered.
 * @param focus The line to keep in view (1-based).
 * @returns The lines, with a note above and below where lines were left out; "" without room.
 */
export function windowAround(lines: string[], focus: number, maxTokens: number): string {
  const costs = lines.map((line) => estimateTokens(line) + 1);
  const total = costs.reduce((sum, cost) => sum + cost, 0);
  if (total <= maxTokens) return lines.join("\n");

  const middle = Math.min(Math.max(focus, 1), lines.length) - 1;
  // Two notes like "… (lines 1 to 120 not shown)".
  let room = maxTokens - 2 * estimateTokens(leftOut(1, lines.length)) - costs[middle];
  if (room < 0) return "";
  let from = middle;
  let to = middle;
  for (;;) {
    const canGoUp = from > 0 && costs[from - 1] <= room;
    if (canGoUp) room -= costs[--from];
    const canGoDown = to < lines.length - 1 && costs[to + 1] <= room;
    if (canGoDown) room -= costs[++to];
    if (!canGoUp && !canGoDown) break;
  }
  const above = from > 0 ? [leftOut(1, from)] : [];
  const below = to < lines.length - 1 ? [leftOut(to + 2, lines.length)] : [];
  return [...above, ...lines.slice(from, to + 1), ...below].join("\n");
}

/** The note in place of lines that did not fit. */
function leftOut(from: number, to: number): string {
  return `… (lines ${from} to ${to} not shown)`;
}

/** The largest share of a small context window kept free for the answer. */
const ANSWER_SHARE = 1 / 4;
/** Kept free for what the server adds around each message, and for estimates that run low. */
const MARGIN_SHARE = 0.08;

/**
 * How many tokens a question may take: the context window without room for the answer and a
 * small margin. An answer limit larger than the window (common: 6,000 tokens in a 4,096 window)
 * gets a quarter of it.
 */
export function questionRoom(contextTokens: number, answerTokens: number): number {
  const answer = Math.min(answerTokens, contextTokens * ANSWER_SHARE);
  return Math.floor(contextTokens * (1 - MARGIN_SHARE) - answer);
}
