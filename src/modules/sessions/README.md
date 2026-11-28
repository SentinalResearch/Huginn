# sessions

Remembers each project's working state between launches, and how long you've worked on it.

## Why it exists

Closing the app shouldn't lose the Mentor conversation, the planning chat and its unsaved plan,
or which files were open. And "time worked" and "sessions" on the Project and Close pages should be real numbers.

## What is saved

| Key | Saved by | What |
| --- | --- | --- |
| `mentor` | mentor_chat | The Mentor feed: questions, answers, events, hints. |
| `planner` | Plan screen | The planning conversation. |
| `planDraft` | Plan screen | The drawn plan while it has unsaved changes (`{ base, draft }`), else null. Saved plans live in the project, not here. |
| `tabs` | Code screen | Open files, the front file, which panels were open. |

Plus **work sessions**: "still working" signals once a minute while the project is open and the
app is in front. Signals more than 15 minutes apart start a new session, so time away isn't
counted.

## Where

One SQLite file, `sessions.sqlite`, in `~/Library/Application Support/com.sentinalresearch.learneditor/`.
Never in the project folder: chats and timings are personal learning data and stay on this Mac.
The plan, which belongs with the code, stays in the project (`project.plan.json`).

## Public interface

From `src/modules/sessions` (index.ts):

| Name | What it does |
| --- | --- |
| `loadState(root, key)` | Saved state for a project, or null. Never throws. |
| `saveStateSoon(root, key, value)` | Saves a moment later; quick changes become one write. |
| `STATE_KEYS` | The keys above. |
| `useWorkSession(root)` | Hook, used once in App.tsx: logs work while a project is open. |
| `sessionStats(root)` | `{ sessions, totalSeconds, lastStart }`. |
| `formatWorked(seconds)` | "2 h 10 min". |

## The two halves

- **Rust** `src-tauri/src/sessions.rs` (rusqlite): tables `project_state` (root, key, json) and
  `work_session` (root, started, last_seen).
- **UI** (this folder): `api.ts` wraps the commands; `state.ts` adds JSON and debounced saving.

| Command | Input | Output |
| --- | --- | --- |
| `session_state_get` | `{ root, key }` | JSON text or null |
| `session_state_set` | `{ root, key, json }` | nothing |
| `session_touch` | `{ root }` | nothing |
| `session_stats` | `{ root }` | `{ sessions, totalSeconds, lastStart }` |

## Example

```ts
import { STATE_KEYS, loadState, saveStateSoon } from "../sessions";

const saved = await loadState<FeedItem[]>(root, STATE_KEYS.mentor);
saveStateSoon(root, STATE_KEYS.mentor, items);
```

## Tests

`state.test.ts` (UI) and the `tests` block in `sessions.rs` (Rust, in-memory database).
