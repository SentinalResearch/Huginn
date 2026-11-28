# Code screen

The screen people spend most of their time in (mockup `#v-code` in
`docs/design/mentor-editor.html`): a full-width editor with the Files, Terminal and Mentor
panels docked around it, a footer bar, quick open, and the screen's controls in the header.

## How it is put together

`CodeScreen.tsx` only wires parts together. Each part has its own file:

| File | What it does |
| --- | --- |
| `usePanels.ts` | Which panels are open; writes `--lw/--rw/--bw` on `#win` (240 / 400 / 208 px) so the view makes room, as the mockup's `panels()`. |
| `useOpenFiles.ts` | Tabs (editor module's reducer) plus open, save, close with an unsaved prompt, apply a mentor edit (one undo step), reveal a line, last saved file, and the committed text per file for gutter marks. |
| `useProjectStatus.ts` | Git status and branch, and the project's Python; refreshed on open, on window focus, after save and commit. |
| `pythonEnv.ts` | Pure: `.learneditor.json` (via project_setup's `projectConfig`) or `.venv/pyvenv.cfg` → interpreter and the footer label "Python 3.12 (.venv)". |
| `runCommand.ts` | Pure: the Run command for a file with that interpreter. |
| `milestoneGroups.ts` | Pure: the plan's files as "Now · …", "Done · …", "Later" (M3, M4), for the Files panel and labels. |
| `useMentorNote.ts` | The mentor's note while closed: header pip (10 s), fading note (4 s), then the quiet `#nudge`. |
| `useCodeKeys.ts` | ⌘B ⌘` ⌘J ⌘P ⌘R ⌘U ⌘S and Esc, in the capture phase so Monaco doesn't eat them. |
| `CodeArea.tsx` | The view: file tabs with crumbs, the editor, the nudge. |
| `HeaderControls.tsx` | Run, tests "passed/total", Mentor icon, portalled into the header's `HEADER_CODE_SLOT`. |
| `StatusFooter.tsx` | `#sbar`: Files and Terminal toggles, branch, Python, Ln/Col, UTF-8, Learning mode. |
| `FilesPanel.tsx` | `.sheet.ftree`: Folders / Milestones views, branch, and the git module's ChangesLine. |
| `EmptyStates.tsx` | No project open; no file open. |
| `codeScreen.css` | Only what the design stylesheet does not cover. |

Placed from other modules: `TerminalSheet` (terminal), `MentorSheet` (mentor_chat),
`CommitSheet` and `ChangesLine` (git), `QuickOpen` and `FileTree` (files), `CodeEditor` and
`EditorTabs` (editor).

## Data it owns

Only in memory: panels, tabs and unsaved text, the cursor. It reads `.learneditor.json` and
`pyvenv.cfg` but never writes them. Saving writes the person's files through the files module.

## Gutter marks

Lines changed since the last commit are marked when the committed text is known without a git
call: a file git calls unchanged *is* its committed text; a file git does not track yet has
none (all lines new). Files already modified when opened get no marks until the git module can
return a file's text at HEAD.

## Tests

`pythonEnv.test.ts`, `runCommand.test.ts`, `milestoneGroups.test.ts`.

## New files and the right-click menu

Like Zed, new files and folders are named straight in the tree: the "+" in the Files panel,
"New file…" in quick open, or New File… / New Folder… in the tree's right-click menu put a name
field where the item will appear. A name may contain folders (`utils/helpers.py`); missing
folders are created and nothing is overwritten. The field and menu live in the `files` module;
`useTreeActions.ts` here does the work behind them: create (and open a new file), rename (closing
and reopening any tabs inside), Move to Trash (asks first, recoverable from the Trash), Reveal in
Finder, and Open in Terminal (sends `cd` to the terminal panel).
