# Code screen

The screen people spend most of their time in (mockup `#v-code` in
`docs/design/mentor-editor.html`): a full-width editor with the Files, Terminal and Mentor
panels docked around it, quick open, the screen's controls in the header, and a thin footer with the
panel buttons and quiet facts.

## How it is put together

`CodeScreen.tsx` only wires parts together. Each part has its own file:

| File | What it does |
| --- | --- |
| `usePanels.ts` | Which panels are open and the Terminal's height (208 px until its top edge is dragged; 120 px up to the window minus 160 px); "Just the code" (`toggleFocus`) closes them all and brings the same ones back; writes `--lw/--rw/--bw` and `--term-h` on `#win` so the view makes room, as the mockup's `panels()`. The height is saved per project with the tabs (`useSavedTabs.ts`). |
| `useCodeRequest.ts` | Carries out a `CodeRequest` from another screen (Commit page, a failing test at its `def` line with the Tests tab, a file at a line, the Mentor with a question waiting), and the same for the Tests and Problems rows. |
| `useOpenFiles.ts` | Tabs (editor module's reducer) plus open, save, close with an unsaved prompt, apply a mentor edit (one undo step), reveal a line, last saved file, the committed text per file for gutter marks, and catching up with files changed on disk (see below). Also the editor groups (editor module's `editorGroups.ts`): split, move a dragged tab, focus, resize, restore. |
| `useNavigation.ts` | Back and Forward through places in the code (editor module's `navigationHistory.ts`): records the focused editor's cursor, and reopens a place in its group. |
| `useFormatting.ts` | Ruff formatting: format on save (passed to useOpenFiles as `prepareSave`), quick open's "Format document", Monaco's ⇧⌥F, and the note when a format can't run. |
| `diskPrompts.ts` | The two "File changed on disk" questions: reload or keep my edits, and save over a newer file. |
| `useProjectStatus.ts` | Git status and branch, and the project's Python; refreshed on open, on window focus, when the project folder changes on disk (the files module's watch), after save and commit. |
| `pythonEnv.ts` | Pure: `.learneditor.json` (via project_setup's `projectConfig`) or `.venv/pyvenv.cfg` → interpreter and the status label "Python 3.12 (.venv)". |
| `runCommand.ts` | Pure: the Run command for a file with that interpreter. |
| `milestoneGroups.ts` | Pure: the plan's files as "Now · …", "Done · …", "Later" (M3, M4), for the Files panel and labels. |
| `useMentorNote.ts` | The mentor's note while closed: header pip (10 s), fading note (4 s), then the quiet `#nudge`. |
| `useCodeKeys.ts` | The screen's shortcuts from the person's bindings (keyboard module; out of the box ⌘B ⌘` ⌘J ⇧⌘B ⌘R ⌘U ⌘S ⇧⌘F), plus ⌘P, ⌘\ (split), ⌃- / ⌃⇧- (Back, Forward), a mouse's side buttons, and Esc, in the capture phase so Monaco doesn't eat them. |
| `CodeArea.tsx` | The view: editor groups (ui_kit SplitView), each with file tabs and Back / Forward / Split buttons over its editor; tab dragging between groups; the nudge. |
| `HeaderControls.tsx` | The screen's parts of the header, portalled into its slots: the open file and function (`HEADER_PLACE_SLOT`, inside the search box), and Run, Step, tests "passed/total" and the Mentor (`HEADER_CODE_SLOT`). |
| (from `debugger`) | `StepBar` above the tabs and `ValuesPanel` in the Files panel's place, while a program is stepped through. |
| `StatusFooter.tsx` | The footer: Files, Terminal (with failing tests), the branch with changed files (opens Commit); then the current task, Ln/Col, Python, the mode, "No Python smarts", and "Just the code". Also `ProblemNote`, the note over the code when a file can't be saved or formatted. |
| `FilesPanel.tsx` | `.sheet.ftree`: Folders / Milestones views and the git module's ChangesLine. |
| `EmptyStates.tsx` | No project open; no file open. |
| `codeScreen.css` | Only what the design stylesheet does not cover. |

Placed from other modules: `TerminalSheet` (terminal), `MentorSheet` (mentor_chat),
`CommitSheet` and `ChangesLine` (git), `QuickOpen`, `FindInFiles` and `FileTree` (files), `CodeEditor` and
`EditorTabs` (editor).

## Several files at once

⌘\ or the split button at the end of a tab row opens a second editor group beside the one in
use, showing the same file (⌥-click: underneath). Open files go to the group in use (the one
clicked last; the others show their front tab without the grey fill). Drag a tab into another
group to move it there, or onto any group's edge to open a new group on that side; a group
whose last tab closes goes away. Drag the line between groups to resize them. The groups, their
tabs and sizes are saved with the tabs (`useSavedTabs.ts`) and come back when the project opens.

## Back and Forward

The ‹ › buttons at the end of each tab row, ⌃- and ⌃⇧-, or a mouse's side buttons step through
the places the person has been: another file, or a jump of more than ten lines in one file (a
click far away, a test row, a mentor link). Typing and arrow keys only update the current place.

## Data it owns

Only in memory: panels, tabs and unsaved text, the cursor, the Back and Forward history. It reads `.learneditor.json` and
`pyvenv.cfg` but never writes them. Saving writes the person's files through the files module.

## Gutter marks

Lines changed since the last commit are marked when the committed text is known without a git
call: a file git calls unchanged *is* its committed text; a file git does not track yet has
none (all lines new). Files already modified when opened get no marks until the git module can
return a file's text at HEAD.

## Python smarts

`usePythonSmarts` (language_server module) runs basedpyright for the project: hover, completions,
parameter hints, go to definition (F12 or ⌘-click; another file opens in its tab), rename (F2;
other files change through `replaceInFiles`, like Replace all), go to symbol (⌘⇧O) and type
errors as squiggles. When basedpyright is not installed the tab row shows "No Python smarts",
with how to install it in its tooltip.

## Ruff squiggles

The checks module's `useRuffMarkers` underlines Ruff's problems in the editor. Ruff reads the
files on disk, so after every save (⌘S, the editor's own ⌘S, or Run) the screen calls
`checks.refreshProblems()` and the squiggles catch up. Hover a squiggle to read the rule.

## Formatting

Python files are formatted with Ruff (`ruff format`, the project's own Ruff settings) when saved,
with ⇧⌥F in the editor, and with "Format document" in quick open. The editor shows the change
as one ⌘Z step, and only the lines that changed are replaced, so the cursor stays put. Code with
a syntax error is saved as typed; a note over the code says why it was not formatted.

## Find in files

⌘⇧F (or "Find in files" in quick open) opens the files module's `FindInFiles` sheet. Open tabs
are searched with their unsaved text. "Replace all" asks first, then `useOpenFiles`'
`replaceInFiles` changes each file: an open tab gets an unsaved edit (one ⌘Z step, saved with
⌘S as usual); a file with no tab is written straight to disk (git shows it as changed). Plain
⌘F stays Monaco's find and replace inside the file in front.

## Files changed on disk

When a file behind an open tab changes outside the app (a `git pull` in the terminal, a
formatter, another editor), the tab catches up on the next refresh: about half a second later
through the folder watch, or on window focus for `.gitignore`d files the watch skips.

- A tab without unsaved edits simply takes the new text, as one step ⌘Z can undo.
- A tab with unsaved edits asks: "Reload from disk" or "Keep my edits". Keeping them records
  the newer disk text, so the tab stays dirty and the next save replaces it on purpose.
- Every save first reads the file. If it changed since the tab last read it (and the person was
  not asked yet), the save asks before replacing it, so a stale tab never silently wins.
- A file deleted on disk keeps its tab; saving writes it again.

## Tests

`pythonEnv.test.ts`, `runCommand.test.ts`, `milestoneGroups.test.ts`. Editor groups and Back /
Forward are tested in the editor module (`editorGroups.test.ts`, `navigationHistory.test.ts`).

## New files and the right-click menu

Like Zed, new files and folders are named straight in the tree: the "+" in the Files panel,
"New file…" in quick open, or New File… / New Folder… in the tree's right-click menu put a name
field where the item will appear. A name may contain folders (`utils/helpers.py`); missing
folders are created and nothing is overwritten. The field and menu live in the `files` module;
`useTreeActions.ts` here does the work behind them: create (and open a new file), rename (closing
and reopening any tabs inside), Move to Trash (asks first, recoverable from the Trash), Reveal in
Finder, and Open in Terminal (sends `cd` to the terminal panel, on its Terminal tab). Move to
Trash uses Apple's NSFileManager (no "control Finder" permission), and a failed Trash or Reveal
shows a small alert instead of failing silently.
