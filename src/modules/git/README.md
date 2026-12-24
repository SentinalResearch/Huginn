# git

Shows which files changed since the last commit (markers in the file tree, the quiet
"3 changes +34 −2  Commit…" line), and makes commits from the Commit page.

## Why it exists

Committing often is a habit worth learning, and the diff is the clearest picture of what you
just did. The Commit page shows each changed file and its diff, and the Mentor drafts a message
from the changes for you to edit in your own words. Everything stays local: this module never
pushes, fetches or uses the network.

## Public interface

From `src/modules/git` (index.ts):

| Name | What it does |
| --- | --- |
| `gitStatus(root)` | Changed files in the repo at `root` (absolute paths), for the tree markers. Empty if not a repo. |
| `gitBranch(root)` | The current branch name, or null (no repo, no commits yet, or detached). |
| `markerFor(path, isDir, statuses)` | The tree marker: `M`, `U`, `D`, `R`, `!`, `•` for a folder with changes, or `""`. |
| `gitChanges(root)` | `FileChange[]` since the last commit: `{ path, oldPath, kind: M/A/D/R, added, removed, diff, binary }`. |
| `gitCommit(root, paths, message)` | Commits exactly those paths; resolves to the short hash. |
| `gitHeadText(root, path)` | The file's text in the last commit, or null (not committed, binary, or no repo). `path` may be absolute inside `root`. For the gutter marks. |
| `gitAhead(root)` | Commits the branch is ahead of its upstream (as last fetched), 0 without one. For "main ↑1". |
| `ChangesLine` | Props `root`, `onOpen`, optional `refreshSignal`. The `.chg2` line; renders nothing when clean. |
| `CommitSheet` | Props `root`, `open`, `onClose`, `models`, `checks`, `onCommitted`. The Commit page with its own `.scrim`. |

### Commit page behaviour (mockup `#commit`)

- Header "Commit to **main** · 3 files · +34 −2" (counts follow the ticked files; "First commit"
  before there is a branch).
- Every changed file starts ticked, with its letter and +/− counts. Clicking a row previews its
  diff below the list (`.udiff.small`, `.a` / `.d` / `.h` lines; git's own header lines hidden).
- The message box is filled with the Mentor's draft (thinking off; a short imperative subject
  and one body line), with the `.csug` note. If the person types first, the draft does not
  overwrite it. With no Mentor model, or one in the cloud, the box stays empty for them to write.
- `.cwarn` appears when `checks.tests` has failures.
- "Commit N files" is disabled until a file is ticked and the message is not empty. Esc, the
  scrim, × and Cancel close the page. After a commit: `onCommitted()`, then it closes.

The changes line re-reads on project change, window focus, a new `refreshSignal`, and after a
commit made in the app (a `learn-editor:git-changed` window event, see `useChanges.ts`).

## The two halves

- **Rust** (`src-tauri/src/git.rs` for status and branch; `git/changes.rs` for the changes and
  diffs; `git/commit.rs` for commits; `git/head.rs` for the committed text and ahead count). All libgit2 (`git2` crate) calls are in these files.
- **UI** (this folder): `api.ts` wraps the commands; `markers.ts` turns status into letters;
  `changes.ts` the labels and diff lines; `commitMessage.ts` the Mentor prompt and clean-up;
  `useChanges.ts`, `useCommitDraft.ts` the hooks; `ChangesLine.tsx`, `CommitSheet.tsx` the views.

| Command | Input | Output |
| --- | --- | --- |
| `git_branch` | `{ root }` | branch name or null |
| `git_status` | `{ root }` | `FileStatus[]` = `{ path, status }`, where `status` is `new`, `modified`, `deleted`, `renamed` or `conflicted` |
| `git_changes` | `{ root }` | `FileChange[]` (HEAD vs the files on disk, untracked included, ignored excluded, renames found; diff text capped at 16 KB per file) |
| `git_head_text` | `{ root, path }` | the file's committed text, or null (never an error) |
| `git_ahead` | `{ root }` | number of commits ahead of the upstream; 0 when there is no upstream (never fetches) |
| `git_commit` | `{ root, paths, message }` | the new commit's short hash; error text if the message is empty, no paths, or git fails |

`git_commit` builds the commit from the last commit plus the chosen files as they are on disk,
in a separate in-memory index. Anything staged earlier with the git command line is neither
committed by surprise nor lost. It works in a brand-new repository (no HEAD yet), and uses
`user.name` / `user.email` from git config, or "Learner <$USER@localhost>" when they are unset.

## Depends on

Tauri commands, React, and `model_settings` (`chat`, `chatOptionsFor`) for the drafted message;
`checks` for the failing-tests warning (types only). It does not import the `files` module;
App.tsx passes markers into the tree.

## Data it owns

None of its own. It reads the repository's `.git` folder, and on Commit writes a commit there.

## Example

```ts
import { gitChanges, gitCommit, markerFor } from "../git";

const changes = await gitChanges("/Users/me/project"); // [{ path: "habits.py", kind: "M", added: 12, removed: 2, ... }]
await gitCommit("/Users/me/project", ["habits.py"], "Save a habit check-in"); // "3f2a91c"
```

## Tests

`markers.test.ts` and `changes.test.ts` (UI), and the `tests` blocks in `git.rs`,
`git/changes.rs` and `git/commit.rs` (Rust, on throwaway repositories).

## Every project uses git

Git is part of how the app works: commits are the mentor's checkpoints, and the file tree's
markers, the editor's gutter marks, the Commit page and the Close page's checks all read it. So:

- **New projects**: `project_setup` starts git with `init_repo` (branch `main`, a `.gitignore`).
- **Opened folders**: `gitEnsureRepo(root)` (command `git_ensure_repo`) runs every time a project
  opens. It starts git when there is none, adding only the missing `.gitignore` lines. It uses a
  parent repository instead of nesting one, and never starts git in the home folder or the
  disk's root. It never commits: the first commit is the person's, on the Commit page.

| Command | Input | Output |
| --- | --- | --- |
| `git_ensure_repo` | `{ root }` | `{ status: "existing" \| "created" \| "parent" \| "skipped", note }` |

