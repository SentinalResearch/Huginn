/**
 * `project_space` module: puts back what a revision left out, in its old place.
 *
 * When the person asks for a change, the Planner answers with only the milestones and tasks it
 * changed or added (see prompts/planning.ts), so "left out" means "keep". planMerge.ts uses this
 * file for both lists: a plan's milestones, and a milestone's tasks.
 *
 * Pure; tested through planMerge.test.ts.
 */

/**
 * The revised list with the omitted old items back in it.
 *
 * Each omitted item goes right after the item it used to follow (and after anything new the
 * model placed there). When the model sent only new items, they go last: "add reminders" adds
 * to the end of a plan.
 *
 * @param revised What the model sent, in its order; an item it kept or changed has its old id.
 * @param old The list before the revision.
 * @param omitted The old items to put back, in their old order.
 * @returns A new list; the inputs are not changed.
 */
export function withOmitted<T extends { id: string }>(revised: T[], old: T[], omitted: T[]): T[] {
  const oldIds = new Set(old.map((item) => item.id));
  if (!revised.some((item) => oldIds.has(item.id))) return [...omitted, ...revised];

  const result = [...revised];
  for (const item of omitted) {
    let at = placeAfterNeighbour(item, result, old);
    while (at > 0 && at < result.length && !oldIds.has(result[at].id)) at++;
    result.splice(at, 0, item);
  }
  return result;
}

/** Where `item` goes in `result`: right after its nearest earlier neighbour in `old`, or 0 (first). */
function placeAfterNeighbour<T extends { id: string }>(item: T, result: T[], old: T[]): number {
  for (let i = old.findIndex((other) => other.id === item.id) - 1; i >= 0; i--) {
    const neighbour = result.findIndex((other) => other.id === old[i].id);
    if (neighbour !== -1) return neighbour + 1;
  }
  return 0;
}
