# prompts

The instructions each AI role is given: what the Mentor and Planner are told before every chat.

## Why it exists

Prompts shape the AI's behavior as much as code does. Keeping them in one readable, versioned
place means anyone can see exactly what the models are told and tune it. They are written for
small local models: short, direct, most important rule first.

## Public interface

From `src/modules/prompts` (index.ts):

| Name | What it does |
| --- | --- |
| `mentorSystemPrompt(context)` | The Mentor's instructions plus the open file. Rule one: guide, don't take over. |
| `plannerSystemPrompt(context)` | The Planner's instructions plus the open file: small scope, clear finish lines. |
| `fileReminder(context)` | A line added to the newest question: the Mentor already has the file, so it must not ask for it. |
| `trimCode(code)`, `MAX_CONTEXT_CHARS` | Cuts long files to about 3k tokens, marking the cut. |
| `PROMPTS_VERSION` | Bump when a prompt's meaning changes. |

`context` is `{ fileName, language, code }`, or `null` when no file is open.

The ghost-text hint prompt still lives in `ghost_text/ghostText.ts`, next to the rules that clean
its answer; it can move here when it needs tuning.

## Depends on

Nothing.

## Data it owns

None.

## Example

```ts
import { mentorSystemPrompt } from "../prompts";

const system = mentorSystemPrompt({ fileName: "habits.py", language: "Python", code });
```

## Tests

`prompts.test.ts`.
