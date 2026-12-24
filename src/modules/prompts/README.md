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
| `mentorSystemPrompt(context, extras?)` | The Mentor's instructions plus the open file, in the project's mode (`extras.mode`). Build (default): a senior engineer pairing with the person, giving working code fitted to their file for "how do I" and "fix this", and one step in words for "where do I start?". Learn: a tutor that never writes the finished code, even when asked. `extras` may also carry the task, test failures and recent terminal output. |
| `hintLadderPrompt(request)` | Four graded hints as JSON. The last rung is said in words in Learn mode (`mode: "learn"`); a fix must make the failing test pass. |
| `anotherWayPrompt(request)` | One better way to write lines just changed, as JSON. Never a bug fix; keeps every return. |
| `planChatSystemPrompt`, `planJsonSystemPrompt`, `planChangeSystemPrompt`, `planJsonUserMessage` (planning.ts) | The Plan screen's spoken reply and its plan JSON. A first plan is asked for whole; a revision asks only for what changes. The JSON names a pytest test per task and follows what the chat just said. |
| `lineNotesPrompt(request)`, `CODE_MAP_PROMPTS_VERSION` (codeMap.ts) | The Map page's line notes: a one-sentence summary of a function and a short note per line worth explaining, as JSON with real file line numbers. Never fixes the code. |
| `HINT_LADDER_SCHEMA`, `ANOTHER_WAY_SCHEMA`, `LINE_NOTES_SCHEMA`, `PLAN_SCHEMA`, `PLAN_CHANGE_SCHEMA`, `NEW_TASK_SCHEMA`, `WRAP_UP_SCHEMA` (schemas.ts) | The JSON shape each JSON prompt asks for, sent as JSON mode (`ChatOptions.jsonSchema`) so the model server's grammar keeps out prose, fences and broken brackets. Change a prompt's JSON, its schema and its reader together. |
| `plannerSystemPrompt(context)` | The Planner's instructions plus the open file: small scope, clear finish lines. |
| `fileReminder(context)` | A line added to the newest question: the Mentor already has the file, so it must not ask for it. |
| `estimateTokens(text)`, `questionRoom(contextTokens, answerTokens)`, `cutToTokens(text, max)`, `windowAround(lines, focus, max)` (budget.ts) | Fits a request into the model's context window: measures text (on the high side), says how much room a question has, and cuts text at the end or around one line, saying what is left out. |
| `MAX_CODE_TOKENS` | The most of one file ever sent (4,000 tokens). Long files are cut around the cursor, to `context.maxTokens` when that is smaller. |
| `directionReminder(question)` | Added after "where do I start?" and "what next?" (not shown in the chat): answer in words, no code. "" for other questions. |
| `PROMPTS_VERSION` | Bump when a prompt's meaning changes. |

`context` is `{ fileName, language, code, cursorLine?, maxTokens? }`, or `null` when no file is open.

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

`prompts.test.ts`, `budget.test.ts`, `planning.test.ts`, `codeMap.test.ts`, `schemas.test.ts` (each schema accepts its prompt's own example).
