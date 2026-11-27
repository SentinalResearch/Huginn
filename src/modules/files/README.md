# files

Lets the person open a project folder, browse it in a tree, and read and save files.

## Why it exists

Every other part of the editor works on the person's files. This module is the one place that
touches the disk for them, so reading and saving behave the same everywhere.

## Public interface

From `src/modules/files` (index.ts):

| Name | What it does |
| --- | --- |
| `FileTree` | Sidebar tree. Props: `rootPath`, `activePath`, `onOpenFile(path)`, `statusOf(entry)` for markers. |
| `pickFolder()` | Shows the Open Folder dialog. Returns a path or `null`. |
| `listDir(path)` | One level of a folder, folders first. |
| `readFile(path)` / `writeFile(path, text)` | Read or save a text file. |
| `baseName(path)`, `isInside(path, folder)`, `fileBadge(name)` | Path helpers; `fileBadge` gives the tree's colored file icon. |

## The two halves

- **Rust** (`src-tauri/src/files.rs`): the commands `list_dir`, `read_file`, `write_file`.
  These are the only code that reads or writes project files.
- **UI** (this folder): `api.ts` wraps those commands; `FileTree.tsx` draws the tree.

Commands between them:

| Command | Input | Output |
| --- | --- | --- |
| `list_dir` | `{ path }` | `DirEntry[]` = `{ name, path, isDir }` |
| `read_file` | `{ path }` | file text |
| `write_file` | `{ path, contents }` | nothing |

All errors come back as a readable message string.

## Depends on

Tauri (commands and the dialog plugin) and React. It does not know about git: markers are
passed in through `statusOf`.

## Data it owns

None. It reads and writes the person's own files and stores nothing else. The `.git` folder is
never shown.

## Example

```tsx
import { FileTree, pickFolder } from "../files";

const root = await pickFolder();
<FileTree rootPath={root} activePath={null} onOpenFile={open} statusOf={() => ""} />;
```

## Tests

`paths.test.ts` (UI) and the `tests` block in `files.rs` (Rust).
