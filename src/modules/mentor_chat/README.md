# mentor_chat

The chat panel on the right of the editor: ask the Mentor or the Planner about your code.

## Why it exists

Getting unstuck should not mean leaving the editor or pasting code somewhere else. The panel
sends each question with the open file, so the answer is about your actual code. The Mentor is
told to guide rather than write the solution (see the `prompts` module).

## How it behaves

- **Mentor** answers quickly (thinking off by default). **Planner** thinks first (thinking on by
  default). Both are set per role on the Models screen.
- Answers **stream**: words appear as the model writes them, under a progress bar that shows the
  phase (loading, thinking, writing), elapsed time and speed. **Stop** ends an answer early.
- A thinking model's **thinking** shows folded above its answer, never mixed into it.
- If the role's model is **not loaded**, the panel shows a Load button with a progress bar.
- **⌘K** focuses the question box. **Enter** sends, **Shift+Enter** adds a line.
- The last 10 messages are sent as history. **Clear** starts over. History is kept while the
  project is open and is not saved to disk yet.
- Answers are drawn from Markdown as React elements only, never raw HTML.

## Public interface

From `src/modules/mentor_chat` (index.ts):

| Name | What it does |
| --- | --- |
| `MentorPanel` | Props: `models` (from `useModelSettings`), `getContext()` (the open file or null), `focusSignal` (a number that increases on ⌘K), optional `onActivity(text \| null)` (for example "Mentor writing…", for the toolbar). |

## Files

- `MentorPanel.tsx`: the panel. Start here.
- `conversation.ts`: chat turns and what is sent to the model.
- `markdown.ts` / `MarkdownView.tsx`: turning answers into blocks and drawing them.

## Depends on

`model_settings` (streaming, model choice, loading), `prompts` (system prompts), `ui_kit`
(progress bar), all through their `index.ts`.

## Data it owns

The conversation, in memory only.

## Tests

`conversation.test.ts` and `markdown.test.ts`.
