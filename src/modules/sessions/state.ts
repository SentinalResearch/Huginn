/**
 * `sessions` module: saving and loading a project's working state (the Mentor and planning
 * conversations, open tabs, the debugger's dots), as JSON, through the session store.
 *
 * Saving is debounced: many quick changes (a streaming answer, typing) become one write a
 * moment later. `flushStateSaves` writes the waiting ones at once: App calls it before switching
 * or closing a project, and before the app quits (useSaveBeforeQuit.ts), because a change made
 * inside that moment used to be lost. Loading never throws: a missing or unreadable entry gives `null`, so a project
 * always opens, at worst with a fresh state.
 */
import { getStateText, setStateText } from "./api";

/** The keys each part of the app saves under. One place, so they never collide. */
export const STATE_KEYS = { mentor: "mentor", planner: "planner", planDraft: "planDraft", tabs: "tabs", stops: "stops" } as const;
export type StateKey = (typeof STATE_KEYS)[keyof typeof STATE_KEYS];

/** Wait this long after the last change before writing. */
const SAVE_DELAY_MS = 800;

/** A write waiting for its moment: the timer, and the write itself (for flushing early). */
interface PendingWrite {
  timer: ReturnType<typeof setTimeout>;
  write: () => Promise<void>;
}

/** Pending writes, by "root|key", so a newer change replaces an older one not yet written. */
const pending = new Map<string, PendingWrite>();

/** Loads saved state for a project, or null when there is none or it can't be read. */
export async function loadState<T>(root: string, key: StateKey): Promise<T | null> {
  try {
    const text = await getStateText(root, key);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

/** Saves state for a project a moment from now. Side effect: one write to the session store. */
export function saveStateSoon(root: string, key: StateKey, value: unknown): void {
  const id = `${root}|${key}`;
  clearTimeout(pending.get(id)?.timer);
  // The text is made now, so a later change to `value` can't slip into this save.
  const json = JSON.stringify(value);
  const write = () => setStateText(root, key, json).catch((error) => console.warn("Could not save session state:", error));
  const timer = setTimeout(() => {
    pending.delete(id);
    void write();
  }, SAVE_DELAY_MS);
  pending.set(id, { timer, write });
}

/**
 * Writes every waiting save now, instead of a moment from now. Resolves when all are written
 * (failures are logged, never thrown). Side effect: writes to the session store.
 */
export async function flushStateSaves(): Promise<void> {
  const waiting = [...pending.values()];
  pending.clear();
  for (const { timer } of waiting) clearTimeout(timer);
  await Promise.all(waiting.map(({ write }) => write()));
}

/** Formats seconds worked as "2 h 10 min", "45 min" or "under a minute", for the Project page. */
export function formatWorked(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "under a minute";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${minutes} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
