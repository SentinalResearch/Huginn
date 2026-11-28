/**
 * `sessions` module: saving and loading a project's working state (the Mentor and planning
 * conversations, open tabs), as JSON, through the session store.
 *
 * Saving is debounced: many quick changes (a streaming answer, typing) become one write a
 * moment later. Loading never throws: a missing or unreadable entry gives `null`, so a project
 * always opens, at worst with a fresh state.
 */
import { getStateText, setStateText } from "./api";

/** The keys each part of the app saves under. One place, so they never collide. */
export const STATE_KEYS = { mentor: "mentor", planner: "planner", planDraft: "planDraft", tabs: "tabs" } as const;
export type StateKey = (typeof STATE_KEYS)[keyof typeof STATE_KEYS];

/** Wait this long after the last change before writing. */
const SAVE_DELAY_MS = 800;

/** Pending writes, by "root|key", so a newer change replaces an older one not yet written. */
const pending = new Map<string, ReturnType<typeof setTimeout>>();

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
  clearTimeout(pending.get(id));
  pending.set(
    id,
    setTimeout(() => {
      pending.delete(id);
      setStateText(root, key, JSON.stringify(value)).catch((error) => console.warn("Could not save session state:", error));
    }, SAVE_DELAY_MS),
  );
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
