/**
 * `files` module: the "fuzzy-ish" matching behind quick open (⌘P), so "tha" finds
 * "tests/test_habits.py" the way it does in other editors.
 *
 * Pure functions, tested in fuzzy.test.ts. Used by QuickOpen.tsx for both files and commands.
 *
 * The rule: every typed letter must appear in the text, in order (case does not matter).
 * Among the texts that match, a higher score wins. Points come from letters that follow each
 * other, letters at the start of a word, and matches in the file name rather than its folder.
 */

/** Points for each matched letter. */
const LETTER_POINTS = 1;
/** Extra points when a letter directly follows the previous matched letter. */
const RUN_POINTS = 4;
/** Extra points when a letter starts a word (after "/", "_", "-", ".", a space, or at the start). */
const WORD_START_POINTS = 3;
/** Extra points for each letter matched inside the file name, the part people remember. */
const NAME_POINTS = 2;

/** Characters after which a new word starts. */
const WORD_BREAKS = "/_-. ";

/**
 * Scores how well `query` matches `text`. Returns null when it does not match at all; an empty
 * query matches everything with score 0. No errors, no side effects.
 *
 * Letters are matched as early as possible, which is simple and good enough for short lists.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const wanted = query.toLowerCase().replace(/\s+/g, "");
  if (wanted === "") return 0;
  const haystack = text.toLowerCase();
  const nameStart = haystack.lastIndexOf("/") + 1;

  let score = 0;
  let previous = -2;
  let from = 0;
  for (const letter of wanted) {
    const at = haystack.indexOf(letter, from);
    if (at === -1) return null;
    score += LETTER_POINTS;
    if (at === previous + 1) score += RUN_POINTS;
    if (at === 0 || WORD_BREAKS.includes(haystack[at - 1])) score += WORD_START_POINTS;
    if (at >= nameStart) score += NAME_POINTS;
    previous = at;
    from = at + 1;
  }
  return score;
}

/**
 * Keeps the items whose `textOf(item)` matches `query`, best first, at most `limit` of them.
 * Ties keep their original order, so callers can put likely picks (open files) first.
 */
export function rankByQuery<T>(items: T[], query: string, textOf: (item: T) => string, limit: number): T[] {
  return items
    .map((item, index) => ({ item, index, score: fuzzyScore(query, textOf(item)) }))
    .filter((entry): entry is { item: T; index: number; score: number } => entry.score !== null)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.item);
}
