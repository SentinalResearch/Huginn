# files

Lets the person open a project folder, browse it in a tree, and read and save files.

## Why it exists

Every other part of the editor works on the person's files. This module is the one place that
touches the disk for them, so reading and saving behave the same everywhere.

## Public interface

From `src/modules/files` (index.ts):

| Name | What it does |
| --- | --- |
| `FileTree` | The Files panel's tree, drawn as the mockup's `ul.ftl#tvF`. Props: `rootPath`, `activePath`, `onOpenFile(path)`, `statusOf(entry)` for git markers ("M", "U", "•"), optional `laterOf(path)` for a grey "later" label, optional `refreshSignal` (bump it to re-read open folders). Tool folders (`.venv`, `__pycache__`…) are greyed (`.ign`) and stay closed; `.git` is hidden. Optional `actions: TreeActions` turn on the inline name field and the right-click menu's file actions; a new `newItemSignal` (`{ kind: "file" \| "folder", id }`) starts naming a new item at the top. |
| `TreeActions` | What the tree asks its owner to do: `create(kind, parent, name)` and `rename(entry, name)` (each resolves to an error message or `null`), `trash(entry)`, `reveal(path)`, optional `openInTerminal(folder)`. |
| `checkNewFilePath(typed)` | Checks a typed name such as `utils/helpers.py`: `{ ok: true, path }` or `{ ok: false, reason }`. |
| `QuickOpen` | The ⌘P sheet (`.sheet.files`): searches every project file plus the caller's `commands`, ↑ ↓ Enter Esc. Props: `open`, `root`, `onClose`, `onOpenFile(path)`, `commands: QuickCommand[]` (`{ label, keys?, run }`), optional `labelFor(path)` and `preferred` paths. The caller draws the `.scrim`. |
| `FindInFiles` | The ⌘⇧F sheet (quick open's `.sheet.files`, class `fif`): a Find box with Aa (match case), W (whole word) and .* (regex) toggles, a Replace box with "Replace all", and the matches grouped by file (line number, the line with the match marked). ↑ ↓ Enter Esc. Props: `open`, `root`, `onClose`, `textOf(path)` (an open tab's unsaved text, or null), `onOpenMatch(path, line)`, `onReplaceAll(paths, change)` (the caller applies `change` to each file), `confirm(message)`. |
| `buildPattern(query, options)`, `findMatches(text, pattern, limit?)`, `replaceMatches(text, pattern, replacement, options)` | Find in files' matching, one file's text at a time (findText.ts, pure). Matches never span lines; in regex mode the replacement may use `$1` and `$&`. |
| `searchProject(root, pattern, textOf)` | Every match in the project, file by file (the files quick open lists; non-text and very large files skipped), at most `MAX_MATCHES` (2000). Reads only. |
| `listAllFiles(root)` | Every file in the project (skips `.git` and tool folders), for quick open. |
| `fuzzyScore(query, text)`, `rankByQuery(items, query, textOf, limit)` | Quick open's matching: typed letters in order; runs, word starts and file-name hits score higher. |
| `pickFolder()` | Shows the Open Folder dialog. Returns a path or `null`. |
| `listDir(path)` | One level of a folder, folders first. |
| `readFile(path)` / `writeFile(path, text)` | Read or save a text file. |
| `watchFolder(path)`, `unwatchFolder(path)`, `onFilesChanged(handler)` | Watch the open project for changes made outside the app (git pull, Finder, scripts). `handler(root)` runs at most about every half second, after changes that can alter the tree or git markers. The Code screen's `useProjectStatus` uses these to refresh the tree. |
| `createDir(path)`, `renamePath(from, to)`, `trashPath(path)`, `revealInFinder(path)` | Make a folder, rename (never overwrites), move to the Trash (recoverable), show in Finder. |
| `baseName(path)`, `isInside(path, folder)`, `relativePath(path, root)`, `fileBadge(name)`, `isIgnoredFolder(name)`, `isHiddenName(name)` | Path helpers; `fileBadge` gives the tree's two-letter file badge. |

## The two halves

- **Rust** (`src-tauri/src/files.rs`): the commands `list_dir`, `read_file`, `write_file`;
  `src-tauri/src/files/manage.rs` adds `create_dir`, `rename_path`, `trash_path` (the `trash`
  crate, so nothing is deleted for good) and `reveal_in_finder` (`open -R`). These are the only
  code that changes project files. `src-tauri/src/files/watch.rs` watches the open project
  (`watch_folder`, `unwatch_folder`) with the `notify` crate (macOS FSEvents) and its small
  debouncer, and sends the UI a `files-changed` event per batch. It skips tool folders (the
  same list as `paths.ts`), `.gitignore`d paths, `.DS_Store`, our own save temp files, and
  everything in `.git` except `HEAD`, `index` and `refs/heads/` (which move on commit,
  checkout and pull). Ignored files are still shown; they just appear on the next refresh
  (window focus, a save) instead of at once.
- **UI** (this folder): `api.ts` wraps those commands; `FileTree.tsx` draws the tree, with
  `treeState.ts` (shared tree state), `NameField.tsx` (the inline name field, like Zed's: Enter
  or clicking away confirms, Esc cancels, renames select the name without its extension),
  `TreeMenu.tsx` (the right-click menu: New File, New Folder, Rename, Move to Trash, Copy Path,
  Copy Relative Path, Reveal in Finder, Open in Terminal; drawn into `document.body` so no
  panel covers it, and moved by `menuPosition.ts` so it flips up or left to stay on screen) and
  `newName.ts` (name checks);
  `FindInFiles.tsx` is the ⌘⇧F sheet, using `searchProject.ts` (reads every file, 16 at a
  time; no index, since learner projects are small) and `findText.ts` (matching and replacing);
  `QuickOpen.tsx` is the ⌘P sheet, using `allFiles.ts` (recursive listing) and `fuzzy.ts`
  (matching). `files.css` styles the few states the design does not show.

Commands between them:

| Command | Input | Output |
| --- | --- | --- |
| `list_dir` | `{ path }` | `DirEntry[]` = `{ name, path, isDir }` |
| `read_file` | `{ path }` | file text |
| `write_file` | `{ path, contents }` | nothing. All or nothing: the text goes to a hidden file beside the target, which then replaces it in one rename, so a reader or a crash never sees half a file. |
| `create_dir` | `{ path }` | nothing (fails if it exists) |
| `rename_path` | `{ from, to }` | nothing (fails if `to` exists) |
| `trash_path` | `{ path }` | nothing |
| `reveal_in_finder` | `{ path }` | nothing |
| `watch_folder` | `{ path }` | nothing. Replaces any earlier watch; one project at a time. |
| `unwatch_folder` | `{ path }` | nothing (only stops it if `path` is the folder watched) |
| event `files-changed` (Rust → UI) | payload: the watched folder's path | sent at most every 500 ms while changes that matter happen |

All errors come back as a readable message string.

## Depends on

Tauri (commands and the dialog plugin) and React. It does not know about git or the plan:
markers and "later" labels are passed in through `statusOf` and `laterOf`, and quick open's
commands and labels come from the caller.

## Data it owns

None on disk. While a project is open, Rust keeps one folder watch (`FolderWatch` state). It reads and writes the person's own files and stores nothing else. The `.git` folder is
never shown.

## Example

```tsx
import { FileTree, pickFolder } from "../files";

const root = await pickFolder();
<FileTree rootPath={root} activePath={null} onOpenFile={open} statusOf={() => ""} />;

<QuickOpen open={shown} root={root} onClose={hide} onOpenFile={open}
  commands={[{ label: "Run tests", keys: "⌘U", run: runTests }]} />;
```

## Tests

`paths.test.ts`, `fuzzy.test.ts` and `newName.test.ts` (UI); the `tests` blocks in `files.rs`, `files/manage.rs` and `files/watch.rs` (Rust; the last shows which changes refresh the tree).
