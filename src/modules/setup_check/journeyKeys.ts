/**
 * `setup_check` module: which of the journey's keys a key press is. Pure, so journeyKeys.test.ts
 * checks it with what a Mac keyboard really sends. Used by useJourneyKeys.ts.
 */

/** The parts of a KeyboardEvent that decide. */
export type KeyPress = Pick<KeyboardEvent, "key" | "code" | "altKey" | "metaKey" | "ctrlKey" | "shiftKey">;

/** The journey's keys. "Run" is ⌘⏎ (or ⌃⏎), "Explain" is ⌥/. */
export type JourneyKey = "Enter" | "Tab" | "Up" | "Down" | "Run" | "Explain";

/** The keys that need no modifier. */
const PLAIN: Record<string, JourneyKey> = { Enter: "Enter", Tab: "Tab", ArrowUp: "Up", ArrowDown: "Down" };

/**
 * The journey's key for `press`, or null. Option changes the character on a Mac (⌥/ types "÷" on
 * a US keyboard), and other layouts have / on another key (⌥⇧7 on a German one), so the place of
 * the key and both characters count. Not "÷" alone: ⌥ must be held.
 */
export function journeyKey(press: KeyPress): JourneyKey | null {
  const command = press.metaKey || press.ctrlKey;
  if (command) return press.key === "Enter" && !press.altKey ? "Run" : null;
  if (press.altKey) return press.code === "Slash" || press.key === "÷" || press.key === "/" ? "Explain" : null;
  return press.shiftKey ? null : (PLAIN[press.key] ?? null);
}
