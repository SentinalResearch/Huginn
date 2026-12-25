/**
 * `keyboard` module: the list of every keyboard shortcut in Huginn, which ones the person can
 * change, and their changes.
 *
 * Two kinds:
 * - `CODE_ACTIONS`: the Code screen's own shortcuts. The person can rebind these; the Code
 *   screen's useCodeKeys.ts looks keys up in the bindings this file makes.
 * - `FIXED_SHORTCUTS`: shortcuts owned by the app menu, App.tsx, or Monaco itself. Shown in the
 *   list so it is complete, and never given to another action, but not rebindable here (Monaco
 *   and the Mac menu keep their own keys).
 *
 * Changes are saved as overrides only (action id → keys), so a new default in a later version
 * still reaches everyone who never changed that shortcut. Pure apart from the `Storage` passed
 * in; tested in shortcuts.test.ts.
 */
import { KeyCombo, combo, formatCombo, sameCombo } from "./keys";

/** The Code screen actions that have a shortcut (see useCodeKeys.ts). */
export type CodeAction = "toggleFiles" | "toggleTerminal" | "toggleMentor" | "toggleFocus" | "runFile" | "stepThrough" | "runTests" | "save" | "findInFiles";

/** One rebindable shortcut. */
export interface ActionShortcut {
  id: CodeAction;
  /** What it does, as the list shows it. */
  label: string;
  defaultKeys: KeyCombo;
}

/** The Code screen's shortcuts and their default keys, in the order the list shows them. */
export const CODE_ACTIONS: ActionShortcut[] = [
  { id: "save", label: "Save the file", defaultKeys: combo("s") },
  { id: "runFile", label: "Run the file", defaultKeys: combo("r") },
  { id: "stepThrough", label: "Step through the file, line by line", defaultKeys: combo("shift+r") },
  { id: "runTests", label: "Run the tests", defaultKeys: combo("u") },
  { id: "findInFiles", label: "Find in files", defaultKeys: combo("shift+f") },
  { id: "toggleFiles", label: "Show or hide Files", defaultKeys: combo("b") },
  { id: "toggleTerminal", label: "Show or hide the Terminal", defaultKeys: combo("`") },
  { id: "toggleMentor", label: "Ask the Mentor (show or hide it)", defaultKeys: combo("j") },
  { id: "toggleFocus", label: "Just the code (close or bring back the panels)", defaultKeys: combo("shift+b") },
];

/** A shortcut that cannot be changed here. `keys` is shown as written; `combo` (when it is a ⌘ shortcut) guards against reuse. */
export interface FixedShortcut {
  label: string;
  keys: string;
  /** Where it works: "Everywhere", "Code screen" or "In the editor". */
  where: string;
  combo?: KeyCombo;
}

/** Shortcuts owned by the app (App.tsx, the menu) and by Monaco. */
export const FIXED_SHORTCUTS: FixedShortcut[] = [
  { label: "Quick open: files and commands", keys: "⌘P", where: "Everywhere", combo: combo("p") },
  { label: "Settings", keys: "⌘,", where: "Everywhere", combo: combo(",") },
  { label: "Code ⇄ Project page", keys: "⌘M", where: "Everywhere", combo: combo("m") },
  { label: "New project", keys: "⌘N", where: "Everywhere", combo: combo("n") },
  { label: "Open a project", keys: "⌘O", where: "Everywhere", combo: combo("o") },
  { label: "Zoom in, out, back to 100 %", keys: "⌘=  ⌘-  ⌘0", where: "Everywhere", combo: combo("=") },
  { label: "Close a panel or sheet", keys: "Esc", where: "Everywhere" },
  { label: "Split the editor", keys: "⌘\\", where: "Code screen", combo: combo("\\") },
  { label: "Back, forward (or a mouse's side buttons)", keys: "⌃-  ⌃⇧-", where: "Code screen" },
  { label: "Stop here: set or remove a line's dot", keys: "F9", where: "In the editor" },
  { label: "While stepping: next line, into the function, out, run on, stop", keys: "F10  F11  ⇧F11  F5  ⇧F5", where: "Code screen" },
  { label: "Accept ghost text", keys: "Tab", where: "In the editor" },
  { label: "Find and replace in the file", keys: "⌘F  ⌥⌘F", where: "In the editor", combo: combo("f") },
  { label: "Format the file with Ruff", keys: "⌥⇧F", where: "In the editor" },
  { label: "Completions", keys: "⌃Space", where: "In the editor" },
  { label: "Go to definition", keys: "F12 or ⌘-click", where: "In the editor" },
  { label: "Rename everywhere", keys: "F2", where: "In the editor" },
  { label: "Go to a symbol in the file", keys: "⇧⌘O", where: "In the editor", combo: combo("shift+o") },
  { label: "Comment or uncomment lines", keys: "⌘/", where: "In the editor", combo: combo("/") },
  { label: "Undo, redo", keys: "⌘Z  ⇧⌘Z", where: "In the editor", combo: combo("z") },
];

/** ⌘ keys used by the fixed shortcuts besides the ones listed with a `combo` (⌘- ⌘0, ⌥⌘F, ⇧⌘Z…). */
const ALSO_TAKEN = [combo("-"), combo("0"), combo("alt+f"), combo("shift+z"), combo("c"), combo("v"), combo("x"), combo("a"), combo("q"), combo("w"), combo("h")];

/** The person's changes: action → keys. Actions not listed use their default. */
export type ShortcutOverrides = Partial<Record<CodeAction, KeyCombo>>;

/** The keys each Code screen action uses now. */
export type ShortcutBindings = Record<CodeAction, KeyCombo>;

/** localStorage key. Versioned so a future format change can start fresh. */
export const SHORTCUTS_KEY = "learn-editor.shortcuts.v1";

/** The defaults with the person's changes on top. */
export function bindingsFrom(overrides: ShortcutOverrides): ShortcutBindings {
  const bindings = {} as ShortcutBindings;
  for (const action of CODE_ACTIONS) bindings[action.id] = overrides[action.id] ?? action.defaultKeys;
  return bindings;
}

/**
 * Why `keys` cannot be used for `action`, or null when it can: it is a fixed shortcut, the app
 * needs it (copy, paste, quit…), or another action has it.
 */
export function conflictFor(keys: KeyCombo, action: CodeAction, bindings: ShortcutBindings): string | null {
  const fixed = FIXED_SHORTCUTS.find((shortcut) => sameCombo(shortcut.combo, keys));
  if (fixed) return `${formatCombo(keys)} is already “${fixed.label}”.`;
  if (ALSO_TAKEN.some((taken) => sameCombo(taken, keys))) return `${formatCombo(keys)} is kept for the editor and the Mac.`;
  const other = CODE_ACTIONS.find((shortcut) => shortcut.id !== action && sameCombo(bindings[shortcut.id], keys));
  return other ? `${formatCombo(keys)} is already “${other.label}”.` : null;
}

/** The action `keys` runs, or null. */
export function actionFor(keys: KeyCombo | null, bindings: ShortcutBindings): CodeAction | null {
  if (!keys) return null;
  return CODE_ACTIONS.find((shortcut) => sameCombo(bindings[shortcut.id], keys))?.id ?? null;
}

/** True when `value` looks like a KeyCombo. */
function isCombo(value: unknown): value is KeyCombo {
  const candidate = value as KeyCombo;
  return typeof candidate?.key === "string" && candidate.key !== "" && typeof candidate.shift === "boolean" && typeof candidate.alt === "boolean";
}

/** Reads the saved changes. Broken entries, unknown actions and keys that now clash are dropped. */
export function loadOverrides(storage: Storage): ShortcutOverrides {
  let saved: Record<string, unknown> = {};
  try {
    saved = JSON.parse(storage.getItem(SHORTCUTS_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
  const candidates: ShortcutOverrides = {};
  for (const action of CODE_ACTIONS) {
    const keys = saved[action.id];
    if (isCombo(keys)) candidates[action.id] = keys;
  }
  // Checked against all the changes together, so two swapped shortcuts both survive.
  const together = bindingsFrom(candidates);
  const overrides: ShortcutOverrides = {};
  for (const [id, keys] of Object.entries(candidates) as [CodeAction, KeyCombo][]) {
    if (conflictFor(keys, id, together) === null) overrides[id] = keys;
  }
  return overrides;
}

/** Remembers the changes. Side effect: writes to `storage`. */
export function saveOverrides(storage: Storage, overrides: ShortcutOverrides): void {
  storage.setItem(SHORTCUTS_KEY, JSON.stringify(overrides));
}
