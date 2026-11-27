/**
 * App shell: remembers recently opened project folders for the welcome screen.
 *
 * Stored in the window's localStorage, which Tauri keeps between launches. The list logic is
 * pure (tested in recentProjects.test.ts); only `loadRecent` and `saveRecent` touch storage.
 */

/** One remembered project. */
export interface RecentProject {
  path: string;
  /** When it was last opened, as milliseconds since 1970 (Date.now()). */
  openedAt: number;
}

/** How many projects the welcome screen lists. */
export const MAX_RECENT = 6;

/** localStorage key. Versioned so a future format change can start fresh. */
const STORAGE_KEY = "learn-editor.recent-projects.v1";

/** Returns the list with `path` moved to the top (or added), newest first, capped at MAX_RECENT. */
export function addRecent(list: RecentProject[], path: string, now: number): RecentProject[] {
  const others = list.filter((p) => p.path !== path);
  return [{ path, openedAt: now }, ...others].slice(0, MAX_RECENT);
}

/** A short "when" for the list: Today, Yesterday, or a date like "Nov 12". */
export function describeWhen(openedAt: number, now: number): string {
  const day = (t: number) => new Date(t).toDateString();
  if (day(openedAt) === day(now)) return "Today";
  if (day(openedAt) === day(now - 24 * 60 * 60 * 1000)) return "Yesterday";
  return new Date(openedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Reads the saved list. A missing or broken entry gives an empty list. */
export function loadRecent(): RecentProject[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Saves the list. */
export function saveRecent(list: RecentProject[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}
