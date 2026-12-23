# model_settings

Connects the editor to local model servers: which models exist, which are loaded, which model
does which job, how each one answers, and how to call them.

## Why it exists

All AI features run on the person's own machines (design decision: all models local). This
module is the one place that knows which servers exist and how to talk to them. Ghost text, the
Mentor chat and the Planner all go through it.

## Roles and their options

| Role | Job | Thinking by default | Good fit |
| --- | --- | --- | --- |
| Completions | Ghost text while typing | Off (always) | A small coder model on the Mac (qwen2.5-coder 1.5B, ~0.1 s) |
| Mentor | Chat, reviews, hints | **Off**, so it answers quickly | A larger model |
| Planner | Plans and project decisions | **Medium**, since plans are worth the wait | A larger model; can be the same as Mentor |

Each role has its own **thinking** level (Off, Low, Medium, High, Auto), **max length** (tokens),
and **temperature**, set on the Models screen. Thinking is controlled with the
`reasoning_effort` field, which Ollama and LM Studio both accept; `"none"` switches it off.
A model that cannot think refuses any level (Ollama: 400 "does not support thinking"); Rust then
asks once more without one, so such models work in every role.
Measured on qwen3.8-27b: 0.3 s with thinking off against 0.9 s with it on, for the same answer.

On first launch, each role without a model gets a suggestion from the first endpoint that
answers (`suggestModel`): loaded models first, a "coder" model for Completions, another chat
model for the others.

## Loading and unloading

The Models screen lists each server's models with Loaded / Not loaded, size, and which roles use
them, plus Load and Unload buttons with a progress bar. The Mentor panel offers Load when its
model isn't in memory. Errors from the server (for example "model requires 18.8 GiB but only
11.2 GiB are available") are shown as they are.

| Server | List | Load | Unload |
| --- | --- | --- | --- |
| LM Studio | `GET /api/v1/models` | `POST /api/v1/models/load` | `POST /api/v1/models/unload` (per instance) |
| Ollama | `GET /api/tags` + `/api/ps` | `POST /api/generate` with `keep_alive: -1` | same with `keep_alive: 0` |
| Other OpenAI-compatible | `GET /v1/models` | not possible | not possible |

## Context windows

A context window is the most tokens a model holds, question and answer together. Servers refuse a
longer question. Ollama's window is 4,096 tokens on a machine with less than about 24 GB of GPU
memory. `choiceFor(role)` includes `contextTokens`: what the server reports for a loaded model
(Ollama `/api/ps`, LM Studio's loaded instances), else `DEFAULT_CONTEXT_TOKENS` (4,096). Callers
cut long files to it with `prompts/budget.ts`. The size is the server's setting: a larger one
(`OLLAMA_CONTEXT_LENGTH`, or the slider in LM Studio) lets the Mentor see more code.

## Streaming answers

Long answers stream: Rust reads the server's event stream and emits `model-stream` events
(`{ requestId, kind: "reasoning" | "text", text }`). `useStreamedAnswer` collects them, and
`streamProgress.ts` turns the state into a phase (waiting, thinking, writing, done, stopped,
failed), a progress fraction (tokens so far against the role's max length) and a label with
elapsed time and tokens per second. Stop sets a flag that ends the stream and closes the
connection, so the server stops generating too; it works even before the first word, while the
server is still loading the model or reading the prompt. A streamed answer has no overall time
limit: it ends only if the server sends nothing for 5 minutes, with a message that says so.

## Public interface

From `src/modules/model_settings` (index.ts):

| Name | What it does |
| --- | --- |
| `useModelSettings()` | Hook, used once in App.tsx. Returns `settings`, `statuses`, `jobs`, `update`, `updateRole`, `recheck`, `setLoaded(endpoint, model, load)`, `choiceFor(role)` (endpoint, model, choice, request options, `contextTokens`), `isLoaded(role)`. |
| `ModelsView` | The Models part of the Settings page (⌘,): ghost-text help level (Line / Hint / Off), model servers, roles, and a try box. Props: `handle` (from the hook), `onDone`. Uses the page layout classes from `src/shell/settings.css`. |
| `useStreamedAnswer()` | Hook for one streaming answer: `state`, `now`, `start(endpoint, model, messages, options)`, `stop()`, `lastError()`. |
| `describeProgress`, `progressOf`, `isActive`, `tokensSoFar` | Read a stream's state for display. |
| `streamChat`, `chat`, `completeCode` | Calls: streamed chat, whole chat, fill-in-the-middle code. |
| `serverInfo`, `loadModel`, `unloadModel` | Server management. |
| `chatOptionsFor(choice)` | A role's choices as request options (thinking → `reasoningEffort`). |
| `parseSettings`, `suggestModel`, `formatSize`, `DEFAULT_SETTINGS`, `ROLE_DEFAULTS`, `ROLES`, `THINKING_LEVELS` | Pure helpers and constants. |

## Files

- `settings.ts`: the settings, role defaults, thinking options. Start here.
- `streamProgress.ts`: the life of a streaming answer, as pure functions.
- `useModelSettings.ts`, `useStreamedAnswer.ts`: React hooks.
- `api.ts`: every Tauri call in the module.
- `ModelsView.tsx`: the Settings view, with the help level. Its parts: `EndpointsSection.tsx` (servers, models, load and unload), `RolesSection.tsx` (a model and options per role, speed test), `TrySection.tsx` (any prompt, streamed), `viewParts.tsx` (shared labels, segmented control, progress line). Styles: `models-view.css`.

## The Rust half

| File | Job |
| --- | --- |
| `src-tauri/src/model_client.rs` | `model_list`, `model_chat`, `model_complete_code`, shared HTTP helpers. Plain http only (no TLS): models live on this Mac or the local network. |
| `src-tauri/src/model_stream.rs` | `model_chat_stream`, `model_cancel`. |
| `src-tauri/src/model_server.rs` | `model_server_info`, `model_load`, `model_unload`. |
| `src-tauri/src/model_settings.rs` | `model_settings_load`, `model_settings_save`: `model-settings.json` in `~/Library/Application Support/com.sentinalresearch.learneditor/`. |

| Command | Input | Output |
| --- | --- | --- |
| `model_list` | `{ baseUrl, apiKey }` | model ids |
| `model_chat` | `{ baseUrl, apiKey, model, messages, options }` | `{ text, reasoning, millis, finish }` |
| `model_chat_stream` | `{ requestId, baseUrl, apiKey, model, messages, options }` | same, after streaming `model-stream` events |
| `model_cancel` | `{ requestId }` | nothing |
| `model_complete_code` | `{ baseUrl, apiKey, model, prefix, suffix, maxTokens }` | `{ text, reasoning, millis, finish }` |
| `model_server_info` | `{ baseUrl, apiKey }` | `{ kind, models: [{ id, loaded, sizeBytes, kind, thinkingOptions, contextLength }] }` |
| `model_load` / `model_unload` | `{ baseUrl, apiKey, kind, model }` | nothing |
| `model_settings_load` / `model_settings_save` | nothing / `{ json }` | settings text / nothing |

`options` is `{ maxTokens, temperature, reasoningEffort }`. `finish` is `stop`, `length` (hit
max length), `cancelled`, or empty. `baseUrl` may be typed with or without `/v1`.
LM Studio ignores the `suffix` of fill-in-the-middle, so Completions works best on Ollama.

## Depends on

Tauri commands, React, and `ui_kit` (progress bar) through its index.

## Data it owns

`model-settings.json`: endpoints (name, address, optional API key), each role's model and
options, and the ghost-text help level. The API key is stored in plain text in that file;
local servers normally need none.

## Example

```ts
import { useModelSettings, useStreamedAnswer } from "../model_settings";

const models = useModelSettings();
const answer = useStreamedAnswer();
const planner = models.choiceFor("planner");
if (planner) answer.start(planner.endpoint, planner.model, [{ role: "user", content: "Plan a todo app" }], planner.options);
```

## Tests

`settings.test.ts` and `streamProgress.test.ts` (UI); the `tests` blocks in each Rust file.
Live checks against a real server, skipped by default (`loads_and_unloads` really reloads the
planner model):

```bash
cd src-tauri && MODEL_URL=http://192.168.50.1:1234 PLANNER_MODEL=qwen/qwen3.8-27b cargo test --test live_models -- --ignored --nocapture --test-threads=1
```
