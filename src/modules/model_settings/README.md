# model_settings

Connects the editor to local model servers: which models exist, which are loaded, which model
does which job, how each one answers, and how to call them.

## Why it exists

All AI features run on the person's own machines (design decision: local by default; OpenRouter
is the one opt-in, see "Cloud models"). This module is the one place that knows which servers exist and how to talk to them. Ghost text, the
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
| Unsloth Studio, llama.cpp, vLLM, others | `GET /v1/models` | not possible | not possible |

### Context length ("Find what fits")

The context length is how much text a model reads at once (prompt, file, chat and answer). Too
short and the server silently drops the start of the prompt; too long and the model does not
fit in GPU memory. LM Studio rows show it ("context 152k of 262k") and offer **Find what fits**:
`model_context.rs` loads the model a few times, halving the gap between the longest length that
loaded and the shortest that failed (4,096-token steps), saves the answer in
`contextLengths["endpointId|model"]`, and leaves the model loaded with it. **Load** then always
uses the saved length. It measures next to whatever else is loaded, so run it with the models
you use together already loaded. On 2 × RTX 5060 Ti 16 GB, qwen3.8-27b Q4_K_M fits 151,552
tokens (7 loads, 82 s) and gemma-4-12b-qat its full 262,144, with no change in speed.

Watch out: when a request reaches LM Studio for a model that is not loaded, LM Studio loads it
by itself with only 8,192 tokens. Load models from the Models screen first. Ollama sets the
length per request on the server (`OLLAMA_CONTEXT_LENGTH`), which its OpenAI-compatible API
cannot change, so Ollama rows show only the context a loaded model has, and no Find button.

`choiceFor(role)` includes `contextTokens`: the context the server reports for a loaded model
(LM Studio; Ollama through `/api/ps`; Unsloth Studio, vLLM and llama.cpp in `/v1/models`, see
`parse_openai_models` in model_server.rs), else `DEFAULT_CONTEXT_TOKENS` (4,096, Ollama's default
on a machine with less than about 24 GB of GPU memory). Callers cut long files to it with
`prompts/budget.ts`, because Ollama refuses a question that is too long. A length saved by "Find
what fits" is not used until the model is loaded with it.

## Downloading models (Ollama only)

The Setup check's **Get models** downloads models into Ollama: `pullModel(baseUrl, model,
onEvent)` calls `model_pull` (model_pull.rs), which sends `POST /api/pull` with
`stream: true` and emits a `model-pull` event per progress line (`{ requestId, status, digest,
completed, total }`). Ollama sends the bytes of each layer separately, so `pullProgress.ts`
adds the layers up for one smooth bar (`pullFraction`, `pullLabel`). Stop uses `model_cancel`,
the same stop flags as streamed answers; Ollama keeps the downloaded layers, so pulling again
resumes. Nothing downloads without a click.

**Why this is not the OpenAI-compatible API.** AGENTS.md says model calls use only that API,
and they still do: every chat, completion and speed test goes through it. That API cannot
manage models, though, so the management calls use each server's own endpoints, as listed
under "Loading and unloading" above (Ollama's `/api/tags`, `/api/ps`, `/api/generate` with
`keep_alive`; LM Studio's `/api/v1/models/…`). `/api/pull` is one more of these management
calls. It goes to the person's own Ollama, which downloads from its model library; Huginn
itself still talks only to the local server.

## Cloud models (OpenRouter, off by default)

For people whose computer can't run a good model. Settings › Models › **Cloud models** takes the
person's own OpenRouter key; `cloud_key_save` checks it and keeps it in the macOS Keychain, never
in `model-settings.json`. That adds one endpoint; no role is switched to it. **Turn off** deletes
the key and the endpoint, and roles that used it get a local model again.

Every model request passes `cloud::apply_rules` (from `model_client::send_with_key`), so these
hold whatever the UI does:

| Rule | Why |
| --- | --- |
| https only to openrouter.ai; other https addresses are refused | One place to reason about what leaves the Mac |
| Only the model list and chat answers | Ghost text would send code at nearly every pause |
| Only models ending in `:free` | A key with credits is never charged |
| `provider.data_collection` is always `"deny"` | Skips providers that may store and train on the code |
| The key comes from the Keychain, whatever the UI passes | The settings file is plain text |

Many free models always think, so "Off" is sent as `"minimal"` and every answer gets room for at
least 4,000 tokens.

A local server that needs https (a tunnel, for example) is refused by the same rule, as before.

**Nothing is sent unasked.** With a cloud Mentor, `automaticChoiceFor` returns null, so there are
no ideas after a save, no notes on failed runs and no drafted commit messages. The project brief,
the wrap-up and the Map's line notes show a button that says what it sends (`useAskFirst`,
`AskCloudButton`); a failed answer needs a new press. Where people type, `CloudNote` says the
message leaves the Mac.

OpenRouter's refusals (wrong key, free limit reached, no provider that keeps nothing) are turned
into a next step by `cloud::explain_refusal` and are not retried, because each try can count
toward the daily limit (about 50 questions without credits).

## Speed test

`runRoleTest(role, call)` (speedTest.ts) makes one short call with a role's own options:
Completions finishes one line of code, Mentor and Planner answer one short question. The
Roles section's **Test** and the Setup check (after Get models) both use it, and
`formatMillis` writes the time ("120 ms", "2.4 s").

## Streaming answers

An answer counts as whole only when the server says so (a finish reason or `[DONE]`). An error sent
in the middle, or a connection closed too soon, makes the call fail with "The answer stopped early".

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
| `automaticChoiceFor(role)` (on the handle) | `choiceFor` for work nobody asked for: null for a cloud model. |
| `isCloud(endpoint)`, `useAskFirst(call, key)`, `CloudNote`, `AskCloudButton` | Know, ask about and label questions that leave this Mac. |
| `useStreamedAnswer()` | Hook for one streaming answer: `state`, `now`, `start(endpoint, model, messages, options)`, `stop()`, `lastError()`. |
| `describeProgress`, `progressOf`, `isActive`, `tokensSoFar` | Read a stream's state for display. |
| `streamChat`, `chat`, `completeCode` | Calls: streamed chat, whole chat, fill-in-the-middle code. |
| `serverInfo`, `loadModel`, `unloadModel` | Server management. |
| `pullModel(baseUrl, model, onEvent)` | Downloads a model into Ollama; returns `{ done, stop }`. `done` resolves "success" or "cancelled". |
| `EMPTY_PULL`, `addPullEvent`, `pullFraction`, `pullLabel` | A download's progress, for a ProgressBar (pullProgress.ts, pure). |
| `runRoleTest(role, call)`, `formatMillis(ms)` | The speed test (speedTest.ts). |
| `chatOptionsFor(choice)` | A role's choices as request options (thinking → `reasoningEffort`). |
| `SERVER_PRESETS`, `presetsToOffer(endpoints)`, `parseSettings`, `suggestModel`, `formatSize`, `DEFAULT_SETTINGS`, `ROLE_DEFAULTS`, `ROLES`, `THINKING_LEVELS` | Pure helpers and constants. |

## Files

- `settings.ts`: the settings, role defaults, thinking options. Start here.
- `cloud.ts`: recognising OpenRouter, turning it on and off in the settings (pure). `useAskFirst.ts` and `CloudNote.tsx`: the button and label.
- `streamProgress.ts`: the life of a streaming answer, as pure functions.
- `pullProgress.ts`: the progress of a model download, as pure functions.
- `speedTest.ts`: the speed test.
- `useModelSettings.ts`, `useStreamedAnswer.ts`: React hooks.
- `api.ts`: every Tauri call in the module.
- `ModelsView.tsx`: the Settings view, with the help level. Its parts: `EndpointsSection.tsx` (servers, models, load and unload), `CloudSection.tsx` (OpenRouter on and off), `RolesSection.tsx` (a model and options per role, speed test), `TrySection.tsx` (any prompt, streamed), `viewParts.tsx` (shared labels, segmented control, progress line). Styles: `models-view.css`.

## The Rust half

| File | Job |
| --- | --- |
| `src-tauri/src/model_client.rs` | `model_list`, `model_chat`, `model_complete_code`, shared HTTP helpers. |
| `src-tauri/src/cloud.rs` | The rules every cloud request must pass, `cloud_key_save`, `cloud_key_delete`. |
| `src-tauri/src/cloud_key.rs` | The key in the macOS Keychain. |
| `src-tauri/src/model_stream.rs` | `model_chat_stream`, `model_cancel`. |
| `src-tauri/src/model_server.rs` | `model_server_info`, `model_load`, `model_unload`. |
| `src-tauri/src/model_pull.rs` | `model_pull`: downloads a model into Ollama with streamed progress. |
| `src-tauri/src/model_context.rs` | `model_fit_context`: the longest context a model loads with (LM Studio). |
| `src-tauri/src/model_settings.rs` | `model_settings_load`, `model_settings_save`: `model-settings.json` in `~/Library/Application Support/com.sentinalresearch.learneditor/`. |

| Command | Input | Output |
| --- | --- | --- |
| `model_list` | `{ baseUrl, apiKey }` | model ids |
| `model_chat` | `{ baseUrl, apiKey, model, messages, options }` | `{ text, reasoning, millis, finish }` |
| `model_chat_stream` | `{ requestId, baseUrl, apiKey, model, messages, options }` | same, after streaming `model-stream` events |
| `model_cancel` | `{ requestId }` | nothing |
| `model_complete_code` | `{ baseUrl, apiKey, model, prefix, suffix, maxTokens }` | `{ text, reasoning, millis, finish }` |
| `model_server_info` | `{ baseUrl, apiKey }` | `{ kind, models: [{ id, loaded, sizeBytes, kind, thinkingOptions, maxContext, loadedContext }] }` |
| `model_load` / `model_unload` | `{ baseUrl, apiKey, kind, model }` (+ `contextLength` or null for load) | nothing |
| `model_pull` | `{ requestId, baseUrl, model }` | `{ finish: "success" \| "cancelled" }`, after `model-pull` events |
| `model_fit_context` | `{ baseUrl, apiKey, model }` | `{ tokens, maxTokens, tries: [{ tokens, fits }] }` |
| `cloud_key_save` / `cloud_key_delete` | `{ key }` / nothing | nothing |
| `model_settings_load` / `model_settings_save` | nothing / `{ json }` | settings text / nothing |

`options` is `{ maxTokens, temperature, reasoningEffort, jsonSchema? }`. `jsonSchema`
(`{ name, schema }`, from the prompts module's schemas.ts) turns on JSON mode: it is sent as
`response_format: { type: "json_schema", … }`, which Ollama and LM Studio both accept (LM
Studio does not accept the plainer `json_object`), and the server holds the answer to that
shape. A server that answers a JSON-mode request with a 4xx is asked once more without it. `finish` is `stop`, `length` (hit
max length), `cancelled`, or empty. `baseUrl` may be typed with or without `/v1`.
LM Studio ignores the `suffix` of fill-in-the-middle, so Completions works best on Ollama.

## Depends on

Tauri commands, React, and `ui_kit` (progress bar) through its index.

## Data it owns

`model-settings.json`: endpoints (name, address, optional API key), each role's model and
options, the ghost-text help level, and the context length found per model (`contextLengths`). The API key is stored in plain text in that file;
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

`settings.test.ts`, `streamProgress.test.ts` and `pullProgress.test.ts` (UI); the `tests` blocks in each Rust file.
Live checks against a real server, skipped by default (`loads_and_unloads` really reloads the
planner model):

```bash
cd src-tauri && MODEL_URL=http://192.168.50.1:1234 PLANNER_MODEL=qwen/qwen3.8-27b cargo test --test live_models -- --ignored --nocapture --test-threads=1
```
