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
| `mentorSystemPrompt(context, extras?)` | The Mentor's instructions plus the open file, in the project's mode (`extras.mode`). Build (default): a senior engineer pairing with the person, answering directly with working code fitted to their file and the function or module to look up. Learn: a tutor that never writes the finished code, even when asked. `extras` may also carry the task, test failures and recent terminal output. |
| `hintLadderPrompt(request)` | Four graded hints as JSON. The last rung is said in words in Learn mode (`mode: "learn"`); a fix must make the failing test pass. |
| `anotherWayPrompt(request)` | One better way to write lines just changed, as JSON. Never a bug fix; keeps every return. |
| `planChatSystemPrompt`, `planJsonSystemPrompt`, `planJsonUserMessage` (planning.ts) | The Plan screen's spoken reply and its plan JSON. The JSON names a pytest test per task, keeps ids and finished tasks, and follows what the chat just said. |
| `lineNotesPrompt(request)`, `CODE_MAP_PROMPTS_VERSION` (codeMap.ts) | The Map page's line notes: a one-sentence summary of a function and a short note per line worth explaining, as JSON with real file line numbers. Never fixes the code. |
| `HINT_LADDER_SCHEMA`, `ANOTHER_WAY_SCHEMA`, `LINE_NOTES_SCHEMA`, `PLAN_SCHEMA`, `NEW_TASK_SCHEMA`, `WRAP_UP_SCHEMA` (schemas.ts) | The JSON shape each JSON prompt asks for, sent as JSON mode (`ChatOptions.jsonSchema`) so the model server's grammar keeps out prose, fences and broken brackets. Change a prompt's JSON, its schema and its reader together. |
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

`prompts.test.ts`, `planning.test.ts`, `codeMap.test.ts`, `schemas.test.ts` (each schema accepts its prompt's own example).
