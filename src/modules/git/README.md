# git

Shows which files changed since the last commit, as small markers in the file tree.

## Why it exists

Commits will become mentor checkpoints, and diffs feed reviews. For milestone 1 it only reads
status, so the person can see what they changed. It never commits, stages or uses the network.

## Public interface

From `src/modules/git` (index.ts):

| Name | What it does |
| --- | --- |
| `gitStatus(root)` | Changed files in the repo at `root`. Empty list if `root` is not a repo. |
| `gitBranch(root)` | The current branch name for the toolbar, or null. |
| `markerFor(path, isDir, statuses)` | The tree marker: `M`, `U`, `D`, `R`, `!`, `•` for a folder with changes, or `""`. |

## The two halves

- **Rust** (`src-tauri/src/git.rs`): the `git_status` command. All libgit2 (`git2` crate) calls
  are in that file.
- **UI** (this folder): `api.ts` wraps the command; `markers.ts` turns status into letters.

| Command | Input | Output |
| --- | --- | --- |
| `git_branch` | `{ root }` | branch name or null |
| `git_status` | `{ root }` | `FileStatus[]` = `{ path, status }`, where `status` is `new`, `modified`, `deleted`, `renamed` or `conflicted` |

## Depends on

Tauri commands. It does not import the `files` module; App.tsx passes markers into the tree.

## Data it owns

None. It only reads the repository's `.git` folder.

## Example

```ts
import { gitStatus, markerFor } from "../git";

const statuses = await gitStatus("/Users/me/project");
markerFor("/Users/me/project/main.py", false, statuses); // "M" if main.py changed
```

## Tests

`markers.test.ts` (UI) and the `tests` block in `git.rs` (Rust).
