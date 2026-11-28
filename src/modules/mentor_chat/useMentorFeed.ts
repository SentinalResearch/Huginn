/**
 * `mentor_chat` module: React state for the Mentor panel's feed, plus the events that enter it
 * on their own (a test run finished, a milestone was done).
 *
 * The feed is one list in time order (see feed.ts). useMentorChat, useHints and useIdeas add
 * to it through the handle returned here; MentorFeed.tsx draws it. In memory only.
 */
import { MutableRefObject, useCallback, useEffect, useRef, useState } from "react";
import type { ChecksState } from "../checks";
import type { Plan } from "../project_space";
import { FeedItem, finishedMilestones, testsItem } from "./feed";

/** The most items kept; older ones fall off so a long session stays light. */
export const MAX_FEED_ITEMS = 200;

/** What the feed hook returns. */
export interface MentorFeedHandle {
  /** Every item, oldest first. */
  items: FeedItem[];
  /** The same list, readable inside callbacks without going stale. */
  itemsRef: MutableRefObject<FeedItem[]>;
  /** Adds items at the end (they are the newest). */
  add: (...items: FeedItem[]) => void;
  /** Replaces the item with this id by `change(item)`; does nothing if it is gone. */
  update: (id: string, change: (item: FeedItem) => FeedItem) => void;
  /** Removes the item with this id. */
  remove: (id: string) => void;
  /** Removes every item: a fresh conversation (/clear). */
  clear: () => void;
}

/** How the feed is remembered between launches (passed in by the Code screen; optional). */
export interface FeedStorage {
  /** The saved items, or null. */
  load: () => Promise<unknown>;
  /** Saves the items (the caller debounces). */
  save: (items: FeedItem[]) => void;
}

/** True for something that looks like saved feed items (an old or broken save is ignored). */
function isFeed(value: unknown): value is FeedItem[] {
  return Array.isArray(value) && value.every((item) => item && typeof item === "object" && "id" in item && "kind" in item);
}

/**
 * Keeps the feed, and with `storage`, restores it when the panel opens for a project and saves
 * it after every change. Side effects: only through `storage`.
 */
export function useMentorFeed(storage?: FeedStorage): MentorFeedHandle {
  const [items, setItems] = useState<FeedItem[]>([]);
  const itemsRef = useRef<FeedItem[]>([]);
  itemsRef.current = items;
  // Saving starts only after loading finished, so an empty feed never overwrites a saved one.
  const [loaded, setLoaded] = useState(!storage);

  useEffect(() => {
    if (!storage) return;
    storage
      .load()
      .then((saved) => isFeed(saved) && setItems((now) => (now.length ? [...saved, ...now] : saved).slice(-MAX_FEED_ITEMS)))
      .finally(() => setLoaded(true));
    // Load once per feed; the Code screen remounts the panel for a new project.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (loaded) storage?.save(items);
  }, [items, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = useCallback((...added: FeedItem[]) => {
    if (added.length) setItems((list) => [...list, ...added].slice(-MAX_FEED_ITEMS));
  }, []);
  const update = useCallback((id: string, change: (item: FeedItem) => FeedItem) => {
    setItems((list) => list.map((item) => (item.id === id ? change(item) : item)));
  }, []);
  const remove = useCallback((id: string) => {
    setItems((list) => list.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  return { items, itemsRef, add, update, remove, clear };
}

/**
 * Adds "pytest · 4 passed, 1 failed" when a test run finishes, and "Milestone N done" when the
 * plan shows a milestone newly finished. Inputs come from App.tsx through the sheet's props.
 * Side effects: adds items to the feed.
 */
export function useFeedEvents(feed: MentorFeedHandle, checks: ChecksState | undefined, plan: Plan | null | undefined): void {
  const { add } = feed;

  // A run is new when its finish time changes. The run that already exists when the panel
  // first appears is shown too: it is the person's latest real result.
  const run = checks?.tests ?? null;
  const shownRunAt = useRef<number | null>(null);
  useEffect(() => {
    if (!run || run.ranAt === shownRunAt.current) return;
    shownRunAt.current = run.ranAt;
    add(testsItem(run));
  }, [run, add]);

  // Compare each new plan with the one before to find milestones that just finished.
  const previousPlan = useRef<Plan | null>(plan ?? null);
  useEffect(() => {
    const before = previousPlan.current;
    previousPlan.current = plan ?? null;
    if (before === plan) return;
    add(...finishedMilestones(before, plan ?? null, Date.now()));
  }, [plan, add]);
}
