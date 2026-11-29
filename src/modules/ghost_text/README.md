# ghost_text

Grey suggestions in the editor while the person types Python, from the small Completions model.
Tab accepts; keep typing to ignore.

## Why it exists

It keeps the person moving without taking the keyboard away from them. Suggestions are kept
short (one line), and the Hint level shows the idea instead of the code, so the person still
writes and understands every line.

## Help levels

Chosen in the status bar and saved with the model settings.

| Level | What appears |
| --- | --- |
| Full line | The next line of code (fill-in-the-middle, first line only). |
| Hint | A one-line `# comment` describing the next step. No code. |
| Off | Nothing. |

**Learn mode** (the project's mode, on the plan) never shows a whole line: Full line becomes
Hint while it is on (`effectiveLevel`). Off stays off. Build mode uses the level as chosen.

At the end of a file the suffix is empty, and Ollama then skips fill-in-the-middle and answers
in chat prose. `fimSuffix` sends a single line break instead, which keeps it writing code.

Suggestions only appear at the end of a line, 350 ms after typing pauses. A suggestion that
arrives after the person has kept typing is dropped.

## Public interface

From `src/modules/ghost_text` (index.ts):

| Name | What it does |
| --- | --- |
| `registerGhostText(monaco, deps)` | Turns ghost text on for Python. Returns a disposable. `deps`: `getLevel()`, `complete(prefix, suffix)`, `ask(messages)`, optional `onBusyChange(busy)`, and optional `onAccept(path, fullLine, suggested)`, told when Tab accepts a "Full line" suggestion (Monaco runs the item's command; the Map uses it for "you vs suggested"). |
| `effectiveLevel(chosen, learning)` | The level that applies: Full line becomes Hint in Learn mode. |

## Files

- `ghostText.ts`: the rules (where to suggest, how much context, cleaning answers). Start here.
- `registerGhostText.ts`: the Monaco provider that applies those rules.

## Depends on

Monaco only. The model calls are passed in by App.tsx, so this module does not import
`model_settings`.

## Data it owns

None.

## Example

```ts
import { registerGhostText } from "../ghost_text";

registerGhostText(monaco, {
  getLevel: () => "line",
  complete: (prefix, suffix) => completeCode(endpoint, model, prefix, suffix, 64).then((r) => r.text),
  ask: (messages) => chat(endpoint, model, messages, 60).then((r) => r.text),
});
```

## Tests

`ghostText.test.ts`.
