# mentor_chat

The Mentor panel docked on the right of the code: a calm feed of what happened (tests,
milestones), your questions, the mentor's answers, graded hints, and the occasional "Another
way" idea after you save. It follows the mockup's `#mentor` (`.sheet.mentor`) in
`docs/design/mentor-editor.html`, with its exact class names.

## Why it exists

Getting unstuck should not mean leaving the editor or pasting code somewhere else. The mentor
sees the open file, the cursor line, the current task and the latest test failures, so its
answers are about your actual code. It is told to guide rather than write the solution (see the
`prompts` module), hints come one step at a time, and ideas are offered, never forced.

## How it behaves

- With a cloud Mentor (OpenRouter), the composer says so, and no "Another way" ideas are looked for
  after a save: nothing is sent unless you ask.
- **Feed** (`.mb`), in time order:
  - **Test runs** (`.ev`): "pytest · 4 passed, 1 failed" when a run finishes, with "just now",
    "2 min"… The newest failing run offers **Get a hint →**.
  - **Milestones** (`.ev` + `.mini`): "Milestone N done · name" when the plan shows a milestone
    newly finished, with its tasks as ticks that fill one by one when the panel shows them.
    Opening a plan never announces milestones that were already done.
  - **Your questions** (`.u.you`) with a `.ref` chip such as "habits.py:16".
  - **Mentor answers** (`.m`), streamed, drawn from Markdown: paragraphs, lists, code blocks,
    `code`, **bold** and ==highlight== (the design's yellow `<mark>`). Thinking is never shown
    inline; if a model sends any, it is one quiet folded line under the answer.
  - **Hints** (`.hint`): "Hint 1 of 4", step bars, and **Next hint →**. The Mentor model writes
    four hints in one call (nudge, concept, example, fix); only one more shows per click, so
    the answer never comes first.
  - **Another way** (`.sug`): see below.
  - Empty feed: one calm line in the mentor's voice.
- **Composer** (`.mf .comp2`): **Enter** sends, **Shift+Enter** adds a line, **Esc** calls
  `onClose`. **Include terminal** (on by default) sends the latest test failures and problems,
  and what the terminal showed lately (`getTerminalOutput`, from `run_records`: a run of
  `python main.py` and its traceback), with your question. **Hint** asks for a hint ladder (about what you typed, if anything).
  `.mstat` says "watching habits.py", or "thinking…" / "writing…" while the mentor works (the
  same goes to `onActivity` as "Mentor writing…"). **Stop** ends an answer early.
  `focusSignal` focuses the textarea.
- **The project's mode** (`plan.mode`, chosen on the Plan screen, switchable on the Project
  page). **Build** (the default): the Mentor pairs like a senior engineer. "How do I…" and "fix
  this" get working code fitted to the file, plus the function or module to look up; "where do I
  start?" gets the first step in words, never the whole task written out; a hint shows
  its whole ladder at once, ending with the fix in code; idea cards offer **Apply**.
  **Learn**: the Mentor never writes the finished code for the task, even when asked; the hint
  ladder shows one rung at a time and its last rung says what to change in words; idea cards
  have no **Apply** (the person rewrites it themselves).
- **Another way**: after a save (`lastSaved.at` changes) of a Python file with at least 5 code
  lines, at most once a minute, never while another idea is showing and never while a test
  fails (a "better way" would then be the fix, handed over), the Mentor model is
  asked (thinking off, JSON mode) whether ONE clearly simpler, safer or more idiomatic way
  exists to write the lines just changed. If so, the card shows the function and line (a link
  that calls `onReveal`), the old and new lines as a diff, one sentence on why, and
  **I'll rewrite it** (dismiss and go to the line), **Apply** (calls `onApply`), **Not now**.
  The old lines always come from the saved file, never from the model, and Apply looks for
  them again in the file as it is now (`locateLines`): code typed above them since the save is
  followed, and if the lines themselves were edited, nothing is changed and the card says the
  idea is stale instead of overwriting the wrong code. An idea with fewer `return`, `yield`, `raise`, `def` or `class`
  lines than the lines it replaces is dropped (`dropsNeededCode`): in testing, a model's
  "simpler" version of a function lost its `return count`. While the panel is closed, `onNote("New idea for line N")` tells
  the header; opening the panel or dismissing the card calls `onNote(null)`.
- No header: the mockup hides it (`.mentor .mh{display:none}`). The Code screen opens and closes
  the sheet (header icon, ⌘J).
- The feed is kept in memory while the app runs (up to 200 items) and is not saved to disk.

## Public interface

From `src/modules/mentor_chat` (index.ts):

| Name | What it does |
| --- | --- |
| `MentorSheet` | The panel. Props (`MentorSheetProps`): `open`, `onClose` (Esc in the composer), `models` (from `useModelSettings`), `getContext()` (open file and cursor line, or null), `focusSignal`; optional `onActivity(text \| null)`, `onNote(text \| null)`, `checks`, `getTerminalOutput()`, `plan`, `lastSaved` (`SavedFile`: `path`, `text`, `at`), `onReveal(path, line)`, `onApply(edit: IdeaEdit) → Promise<boolean>` (`IdeaEdit`: `path`, `oldLines`, `fromLine`, `newText`; resolve false when the lines are gone, using `locateLines(text, oldLines, fromLine)`). |
| `SavedFile` | The type of `lastSaved`. |
| `MentorPanel` | Older name, kept so imports compile: the same feed always open, with `models`, `getContext`, `focusSignal`, `onActivity`. Nothing in the app uses it. |

The `.ref` chip and "The cursor is on line N" need `cursorLine` in the `CodeContext` that
`getContext()` returns; without it the chip shows the file name only.

## Files

- `MentorSheet.tsx`: the sheet and its props contract. Start here.
- `MentorFeed.tsx`: wires the hooks to the feed and composer.
- `FeedItems.tsx`: the look of each feed item (mockup markup). `Composer.tsx`: the composer.
- `useMentorFeed.ts`: the feed list, and test-run and milestone events.
- `useMentorChat.ts`: questions and streamed answers. `conversation.ts`: the messages for a
  question, cut to fit the model's context window (rules, question and failures whole; then
  mentioned files, recent turns, and the open file around the cursor).
- `useHints.ts` / `hints.ts`: the hint ladder and reading its JSON.
- `useIdeas.ts` / `ideas.ts`: when to look for "Another way", and trusting the model's JSON.
- `feed.ts`: the feed item types, relative times, finished-milestone detection.
- `context.ts`: the terminal summary, the current task line, the "habits.py:16" chip.
- `modelJson.ts`: finds the JSON object in a model's answer (fences and chatter allowed).
- `markdown.ts` / `MarkdownView.tsx`: turning answers into blocks and drawing them.
- `mentorSheet.css`: only states the mockup does not show (Markdown pieces, quiet notes,
  folded thinking, Hint and Stop buttons, the busy dot, disabled states).

## Depends on

`model_settings` (`useStreamedAnswer`, `chat`, `choiceFor("mentor")`), `prompts` (Mentor,
hint ladder and "Another way" prompts), `checks` (types), `project_space` (plan helpers), all
through their `index.ts`. Styles come from `src/styles/design/` (the mockup's CSS).

## Data it owns

The feed, in memory only.

## Example

```tsx
import { MentorSheet } from "../../modules/mentor_chat";

<MentorSheet
  open={mentorOpen}
  onClose={() => setMentorOpen(false)}
  models={models}
  getContext={() => editorContext()}
  focusSignal={askSignal}
  checks={checks}
  plan={plan}
  lastSaved={lastSaved}
  onReveal={(path, line) => editor.reveal(path, line)}
  onApply={(edit) => editor.replaceLinesIfUnchanged(edit)}
  onNote={setMentorNote}
  onActivity={setActivity}
/>;
```

## Tests

`feed.test.ts`, `ideas.test.ts`, `hints.test.ts`, `context.test.ts`, `conversation.test.ts`,
`markdown.test.ts`, and `FeedItems.test.ts` (checks the markup against the mockup's).

## Conversation layout

A thin line divides one exchange from the next, like Zed's assistant. Your own question sits in
a soft full-width card tinted with the design's `--you` colour; the mentor's answer follows as
plain text with no card, so the two are easy to tell apart. Code blocks wrap rather than scroll sideways. Each question sent to the
model carries `fileReminder()` (from prompts) so the Mentor reads the current file instead of
asking for pasted code.

## "@" files and "/" commands

In the composer, **@** opens a list of the project's files (fuzzy search; ↑ ↓, Enter or Tab to
pick, Esc to close). Mentioned files (up to 3, cut to share about a third of the free room) are sent with the
question, hidden from the chat. A leading **/** lists commands:

| Command | What it does |
| --- | --- |
| `/hint …` | The hint ladder, about the rest of the line if given. |
| `/explain …` | Explains the open file step by step. |
| `/review …` | Reviews the open file: what works, bugs or risks, one thing to learn. |
| `/tests …` | Runs the tests, then talks through the results. |
| `/clear` | Starts a fresh conversation. |

Rules live in `composerTokens.ts` (tested); the pop-up is `useTokenMenu.ts`. The sheet needs the
optional props `listFiles()` and `readProjectFile(path)` for "@" (the Code screen passes them).
