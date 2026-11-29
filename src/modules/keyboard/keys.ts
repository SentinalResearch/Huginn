/**
 * `keyboard` module: one key press as data ("⌘⇧F"), read from a browser key event and written
 * the way Mac menus write it.
 *
 * Pure, tested in keys.test.ts. Every shortcut this module can rebind holds ⌘ (Command), so ⌘
 * is implied; Shift and Option are optional. Keys are read from the event's *physical* key
 * (`event.code`) when it is a letter, digit or the backquote, because with Option held macOS
 * reports a different character (⌥F types "ƒ"), which would never match.
 */

/** A ⌘ shortcut: the key (lower case, "f", "1", "`") and whether Shift and Option are held too. */
export interface KeyCombo {
  key: string;
  shift: boolean;
  alt: boolean;
}

/** Physical keys whose `code` names them better than `key` does. */
const CODE_NAMES: Record<string, string> = { Backquote: "`", Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Minus: "-", Equal: "=" };

/** Keys that are only modifiers: pressing one alone is not a shortcut yet. */
const MODIFIER_KEYS = ["Meta", "Control", "Shift", "Alt", "CapsLock", "Fn"];

/** The key-event fields this file reads (a real KeyboardEvent has them all). */
export type KeyEventLike = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">;

/** The key's name for `event`: from its physical key when that is clearer, else `event.key` in lower case. */
export function keyName(event: KeyEventLike): string {
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3).toLowerCase();
  if (/^Digit[0-9]$/.test(event.code)) return event.code.slice(5);
  return CODE_NAMES[event.code] ?? event.key.toLowerCase();
}

/**
 * The ⌘ shortcut `event` is, or null when ⌘ (or Control) is not held or only modifiers are
 * pressed. Control counts as ⌘, as the app has always treated it.
 */
export function comboFromEvent(event: KeyEventLike): KeyCombo | null {
  if (!(event.metaKey || event.ctrlKey) || MODIFIER_KEYS.includes(event.key)) return null;
  return { key: keyName(event), shift: event.shiftKey, alt: event.altKey };
}

/** True when two shortcuts are the same keys. */
export function sameCombo(a: KeyCombo | null | undefined, b: KeyCombo | null | undefined): boolean {
  return Boolean(a && b) && a!.key === b!.key && a!.shift === b!.shift && a!.alt === b!.alt;
}

/** The shortcut as Mac menus write it, modifiers in Apple's order: "⌥⇧⌘F", "⌘`". */
export function formatCombo(combo: KeyCombo): string {
  const key = combo.key.length === 1 ? combo.key.toUpperCase() : combo.key;
  return `${combo.alt ? "⌥" : ""}${combo.shift ? "⇧" : ""}⌘${key}`;
}

/** Builds a combo from a short text: "f", "shift+f", "alt+shift+f". For writing defaults readably. */
export function combo(text: string): KeyCombo {
  const parts = text.split("+");
  const key = parts[parts.length - 1];
  return { key, shift: parts.includes("shift"), alt: parts.includes("alt") };
}
