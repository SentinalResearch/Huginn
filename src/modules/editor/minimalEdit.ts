/**
 * `editor` module: the smallest single edit that turns one text into another.
 *
 * Why: when a whole new text arrives for an open file (the file changed on disk, Ruff formatted
 * it), replacing *everything* would throw the cursor to the end and scroll the view. Replacing
 * only the part between the common start and the common end keeps the cursor, the scroll and
 * the undo step small. Pure, tested in minimalEdit.test.ts; used by monacoModels.ts.
 */

/** Replace characters `start` up to (not including) `end` of the old text with `text`. */
export interface TextSplice {
  start: number;
  end: number;
  text: string;
}

/** The one splice that turns `before` into `after` (an empty splice when they are equal). */
export function minimalEdit(before: string, after: string): TextSplice {
  let prefix = 0;
  const shortest = Math.min(before.length, after.length);
  while (prefix < shortest && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  // The common end must not overlap the common start (think "aa" → "aaa").
  while (suffix < shortest - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
  return { start: prefix, end: before.length - suffix, text: after.slice(prefix, after.length - suffix) };
}
