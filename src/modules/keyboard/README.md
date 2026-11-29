# keyboard

Every keyboard shortcut in Huginn in one list, shown on the Settings page, with the Code
screen's own shortcuts changeable there.

## Why it exists

Shortcuts are how people get fast, and a list is how they learn them. Before this module the
keys were spread over App.tsx, the Code screen and Monaco, with no way to see them all or to
change one that clashes with a habit from another editor.

## Public interface

From `src/modules/keyboard` (index.ts):

| Name | What it does |
| --- | --- |
| `ShortcutsSection` | The Settings page's "Keyboard shortcuts" section: the Code screen's shortcuts, each with Change (waits for the next ⌘ key press; Esc cancels; clashing keys are refused with the reason) and Default, then every fixed shortcut (app and editor) with where it works. Props: `handle`. |
| `useShortcuts()` | The bindings in use, plus `rebind(action, keys)`, `reset(action)`, `isChanged(action)`. Changes are saved in localStorage (`learn-editor.shortcuts.v1`) as overrides only, so new defaults still reach unchanged shortcuts. App.tsx holds one copy. |
| `CODE_ACTIONS`, `FIXED_SHORTCUTS` | The two lists (shortcuts.ts). Rebindable: save, run file, run tests, find in files, Files, Terminal, Mentor. Fixed: ⌘P ⌘, ⌘M ⌘N ⌘O, zoom, Esc, and Monaco's keys (⌘F, ⌥⇧F, ⌃Space, F12, F2, ⇧⌘O, ⌘/, ⌘Z). |
| `actionFor(keys, bindings)`, `bindingsFrom(overrides)`, `conflictFor(keys, action, bindings)` | Which action keys run; the defaults with changes on top; why keys can't be used (or null). |
| `comboFromEvent(event)`, `formatCombo(keys)`, `combo(text)`, `sameCombo(a, b)` | A ⌘ shortcut as data (`{ key, shift, alt }`), read from a key event by its physical key, and written as Mac menus do ("⇧⌘F"). |
| `isRecordingShortcut()` | True while Settings waits for a new shortcut; App.tsx and the zoom keys stand back meanwhile (recording.ts explains this one piece of global state). |

## Depends on

React only. No Tauri calls.

## Data it owns

The shortcut changes, in the window's localStorage. Nothing in the project.

## Example

```tsx
const shortcuts = useShortcuts();
useCodeKeys(active, actions, shortcuts.bindings);   // the Code screen's keys
<ShortcutsSection handle={shortcuts} />;             // on the Settings page
formatCombo(shortcuts.bindings.runTests);            // "⌘U", shown in quick open
```

## Tests

`keys.test.ts` (reading and writing keys) and `shortcuts.test.ts` (defaults, clashes, saving).
