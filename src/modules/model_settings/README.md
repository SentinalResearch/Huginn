# model_settings

Connects the editor to local model servers and lets the person pick a model for each role.

## Why it exists

All AI features run on the person's own machines (design decision: all models local). This
module is the one place that knows which servers exist, which model does which job, and how to
call them. Ghost text, the mentor and the planner all go through it.

## Roles

| Role | Job | Good fit |
| --- | --- | --- |
| Completions | Ghost text while typing | A small coder model (for example qwen2.5-coder 1.5B) |
| Mentor | Reviews, hints, explanations | A larger model |
| Planner | Kickoff and project manager | A larger model; can be the same as Mentor |

On first launch, each role without a model gets a suggestion from the first endpoint that
answers (`suggestModel`): a "coder" model for Completions, another chat model for the others.

## Public interface

From `src/modules/model_settings` (index.ts):

| Name | What it does |
| --- | --- |
| `useModelSettings()` | Hook: loads and saves settings, checks endpoints. Returns `settings`, `statuses`, `update`, `recheck`, `choiceFor(role)`. Use once, in App.tsx. |
| `ModelsView` | The Models screen. Props: `handle` (from the hook), `onDone`. |
| `chat(endpoint, model, messages, maxTokens)` | A chat answer. |
| `completeCode(endpoint, model, prefix, suffix, maxTokens)` | Code for the gap between prefix and suffix. |
| `listModels(endpoint)` | Model ids an endpoint offers. |
| `parseSettings`, `suggestModel`, `DEFAULT_SETTINGS`, `ROLES` | Pure helpers and constants. |

## The two halves

- **Rust** `src-tauri/src/model_client.rs`: HTTP calls with reqwest, plain http only (no TLS),
  because models live on this Mac or the local network.
- **Rust** `src-tauri/src/model_settings.rs`: stores the settings as `model-settings.json` in
  `~/Library/Application Support/com.sentinalresearch.learneditor/`.
- **UI** (this folder): `api.ts` wraps the commands, `settings.ts` defines the settings,
  `useModelSettings.ts` holds them, `ModelsView.tsx` draws the screen.

| Command | Input | Output |
| --- | --- | --- |
| `model_list` | `{ baseUrl, apiKey }` | model ids |
| `model_chat` | `{ baseUrl, apiKey, model, messages, maxTokens }` | `{ text, reasoning, millis }` |
| `model_complete_code` | `{ baseUrl, apiKey, model, prefix, suffix, maxTokens }` | `{ text, reasoning, millis }` |
| `model_settings_load` | nothing | settings JSON text, or null |
| `model_settings_save` | `{ json }` | nothing |

`baseUrl` may be typed with or without `/v1`. Thinking models (Gemma 4, Qwen 3) send their
thinking separately; it comes back in `reasoning`.

## Depends on

Tauri commands and React. It never imports another module.

## Data it owns

`model-settings.json`: endpoints (name, address, optional API key), the model per role, and
the ghost-text help level. The API key is stored in plain text in that file; local servers
normally need none.

## Example

```ts
import { chat, useModelSettings } from "../model_settings";

const models = useModelSettings();
const planner = models.choiceFor("planner");
if (planner) {
  const reply = await chat(planner.endpoint, planner.model, [{ role: "user", content: "Plan a todo app" }], 1500);
}
```

## Tests

`settings.test.ts` (UI) and the `tests` blocks in `model_client.rs` and `model_settings.rs`.
Live checks against a real server, skipped by default:

```bash
cd src-tauri && MODEL_URL=http://localhost:11434 cargo test --test live_models -- --ignored --nocapture
```
