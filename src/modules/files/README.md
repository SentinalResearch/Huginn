# files

Lets the person open a project folder, browse it in a tree, and read and save files.

## Why it exists

Every other part of the editor works on the person's files. This module is the one place that
touches the disk for them, so reading and saving behave the same everywhere.

## Public interface

From `src/modules/files` (index.ts):

| Name | What it does |
| --- | --- |
| `FileTree` | The Files panel's tree, drawn as the mockup's `ul.ftl#tvF`. Props: `rootPath`, `activePath`, `onOpenFile(path)`, `statusOf(entry)` for git markers ("M", "U", "•"), optional `laterOf(path)` for a grey "later" label, optional `refreshSignal` (bump it to re-read open folders). Tool folders (`.venv`, `__pycache__`…) are greyed (`.ign`) and stay closed; `.git` is hidden. |
| `QuickOpen` | The ⌘P sheet (`.sheet.files`): searches every project file plus the caller's `commands`, ↑ ↓ Enter Esc. Props: `open`, `root`, `onClose`, `onOpenFile(path)`, `commands: QuickCommand[]` (`{ label, keys?, run }`), optional `labelFor(path)` and `preferred` paths. The caller draws the `.scrim`. |
| `listAllFiles(root)` | Every file in the project (skips `.git` and tool folders), for quick open. |
| `fuzzyScore(query, text)`, `rankByQuery(items, query, textOf, limit)` | Quick open's matching: typed letters in order; runs, word starts and file-name hits score higher. |
| `pickFolder()` | Shows the Open Folder dialog. Returns a path or `null`. |
| `listDir(path)` | One level of a folder, folders first. |
| `readFile(path)` / `writeFile(path, text)` | Read or save a text file. |
| `baseName(path)`, `isInside(path, folder)`, `relativePath(path, root)`, `fileBadge(name)`, `isIgnoredFolder(name)`, `isHiddenName(name)` | Path helpers; `fileBadge` gives the tree's two-letter file badge. |

## The two halves

- **Rust** (`src-tauri/src/files.rs`): the commands `list_dir`, `read_file`, `write_file`.
  These are the only code that reads or writes project files.
- **UI** (this folder): `api.ts` wraps those commands; `FileTree.tsx` draws the tree;
  `QuickOpen.tsx` is the ⌘P sheet, using `allFiles.ts` (recursive listing) and `fuzzy.ts`
  (matching). `files.css` styles the few states the design does not show.

Commands between them:

| Command | Input | Output |
| --- | --- | --- |
| `list_dir` | `{ path }` | `DirEntry[]` = `{ name, path, isDir }` |
| `read_file` | `{ path }` | file text |
| `write_file` | `{ path, contents }` | nothing |

All errors come back as a readable message string.

## Depends on

Tauri (commands and the dialog plugin) and React. It does not know about git or the plan:
markers and "later" labels are passed in through `statusOf` and `laterOf`, and quick open's
commands and labels come from the caller.

## Data it owns

None. It reads and writes the person's own files and stores nothing else. The `.git` folder is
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

`paths.test.ts` and `fuzzy.test.ts` (UI) and the `tests` block in `files.rs` (Rust).
