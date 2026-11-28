//! `git` module, Rust half: what changed since the last commit, with line counts and a diff
//! per file, for the "3 changes +34 −2" line and the Commit page.
//!
//! Compares the last commit (HEAD) with the files on disk, staged or not, the way a learner
//! thinks of "my changes". New files count; files `.gitignore` hides do not.
//! All libgit2 calls for this live here and in `commit.rs`. Called by the `git_changes`
//! command and by `commit.rs`.

use git2::{Delta, Diff, DiffFindOptions, DiffOptions, ErrorCode, Patch, Repository, Tree};
use serde::Serialize;

/// Most bytes of diff text sent per file. Enough to read a learner's change; a generated or
/// huge file would only slow the page down.
const MAX_DIFF_BYTES: usize = 16 * 1024;

/// Added to a diff that was cut at `MAX_DIFF_BYTES`.
const CUT_NOTE: &str = "\n… (the rest of this diff is not shown)\n";

/// One changed file, as the UI receives it (`FileChange` in src/modules/git/api.ts).
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    /// Path relative to the project, with "/" between folders, e.g. "tests/test_habits.py".
    pub path: String,
    /// For a rename, where the file was before; otherwise `None`.
    pub old_path: Option<String>,
    /// "M" modified, "A" added (new), "D" deleted, "R" renamed.
    pub kind: &'static str,
    /// Lines added and removed.
    pub added: usize,
    pub removed: usize,
    /// Unified diff text (`git diff` style), at most `MAX_DIFF_BYTES`; "" for binary files.
    pub diff: String,
    pub binary: bool,
}

/// Lists the changes in the git repository at `root` since its last commit.
///
/// Returns an empty list when `root` is not a git repository (a normal state, not an error).
/// Errors: git cannot read the repository.
#[tauri::command(async)]
pub fn git_changes(root: String) -> Result<Vec<FileChange>, String> {
    let Ok(repo) = Repository::open(&root) else {
        return Ok(Vec::new());
    };
    changes_in(&repo).map_err(|e| format!("Cannot read the changes in {root}: {e}"))
}

/// The changes in `repo`, in path order. Used by the command and by `commit.rs`.
pub fn changes_in(repo: &Repository) -> Result<Vec<FileChange>, git2::Error> {
    let head_tree = head_tree(repo)?;
    let mut options = DiffOptions::new();
    // Show new files with their content, file by file, as if they were already added.
    options.include_untracked(true).recurse_untracked_dirs(true).show_untracked_content(true);
    let mut diff = repo.diff_tree_to_workdir_with_index(head_tree.as_ref(), Some(&mut options))?;

    // Without this a moved file shows as one deletion plus one new file.
    let mut find = DiffFindOptions::new();
    find.renames(true).for_untracked(true);
    diff.find_similar(Some(&mut find))?;

    let mut changes = Vec::new();
    for index in 0..diff.deltas().len() {
        if let Some(change) = change_at(&diff, index)? {
            changes.push(change);
        }
    }
    Ok(changes)
}

/// The tree of the last commit, or `None` in a new repository that has no commit yet.
pub fn head_tree(repo: &Repository) -> Result<Option<Tree<'_>>, git2::Error> {
    match repo.head() {
        Ok(head) => Ok(Some(head.peel_to_tree()?)),
        Err(error) if error.code() == ErrorCode::UnbornBranch || error.code() == ErrorCode::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// Builds the change for entry `index` of `diff`, or `None` for entries that are not changes.
fn change_at(diff: &Diff, index: usize) -> Result<Option<FileChange>, git2::Error> {
    let Some(delta) = diff.get_delta(index) else { return Ok(None) };
    let Some(kind) = kind_letter(delta.status()) else { return Ok(None) };
    // A deleted file only has an old side; everything else is named by its new side.
    let side = if kind == "D" { delta.old_file() } else { delta.new_file() };
    let path = side.path().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    let old_path = if kind == "R" { delta.old_file().path().map(|p| p.to_string_lossy().into_owned()) } else { None };

    let (mut added, mut removed, mut text) = (0, 0, String::new());
    if let Some(mut patch) = Patch::from_diff(diff, index)? {
        let (_context, additions, deletions) = patch.line_stats()?;
        added = additions;
        removed = deletions;
        text = cap_text(String::from_utf8_lossy(&patch.to_buf()?).into_owned());
    }
    // libgit2 decides "binary" while building the patch, so ask only now.
    let binary = diff.get_delta(index).map(|d| d.flags().is_binary()).unwrap_or(false);
    if binary {
        text.clear();
    }
    Ok(Some(FileChange { path, old_path, kind, added, removed, diff: text, binary }))
}

/// The letter the Commit page shows for each kind of change, or `None` for "no change".
fn kind_letter(status: Delta) -> Option<&'static str> {
    match status {
        Delta::Added | Delta::Untracked | Delta::Copied => Some("A"),
        Delta::Modified | Delta::Typechange | Delta::Conflicted => Some("M"),
        Delta::Deleted => Some("D"),
        Delta::Renamed => Some("R"),
        _ => None,
    }
}

/// Cuts `text` to `MAX_DIFF_BYTES` on a character boundary and says so at the end.
fn cap_text(mut text: String) -> String {
    if text.len() <= MAX_DIFF_BYTES {
        return text;
    }
    let mut cut = MAX_DIFF_BYTES;
    while !text.is_char_boundary(cut) {
        cut -= 1;
    }
    text.truncate(cut);
    text.push_str(CUT_NOTE);
    text
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::test_support::{commit_all, new_repo};
    use std::fs;

    #[test]
    fn a_folder_without_git_has_no_changes() {
        let dir = tempfile::tempdir().unwrap();
        assert!(git_changes(dir.path().to_string_lossy().into_owned()).unwrap().is_empty());
    }

    #[test]
    fn new_files_count_before_the_first_commit() {
        let (dir, _repo) = new_repo();
        fs::write(dir.path().join("main.py"), "print(1)\nprint(2)\n").unwrap();
        let changes = git_changes(dir.path().to_string_lossy().into_owned()).unwrap();
        assert_eq!(changes.len(), 1);
        assert_eq!((changes[0].path.as_str(), changes[0].kind, changes[0].added, changes[0].removed), ("main.py", "A", 2, 0));
        assert!(changes[0].diff.contains("+print(2)"));
    }

    #[test]
    fn edits_and_deletions_since_the_last_commit() {
        let (dir, repo) = new_repo();
        fs::write(dir.path().join("habits.py"), "a = 1\nb = 2\n").unwrap();
        fs::write(dir.path().join("old.py"), "x = 1\n").unwrap();
        commit_all(&repo, "first");
        fs::write(dir.path().join("habits.py"), "a = 1\nb = 3\nc = 4\n").unwrap();
        fs::remove_file(dir.path().join("old.py")).unwrap();

        let changes = changes_in(&repo).unwrap();
        let habits = changes.iter().find(|c| c.path == "habits.py").unwrap();
        assert_eq!((habits.kind, habits.added, habits.removed), ("M", 2, 1));
        let old = changes.iter().find(|c| c.path == "old.py").unwrap();
        assert_eq!((old.kind, old.removed), ("D", 1));
    }

    #[test]
    fn ignored_files_are_left_out() {
        let (dir, _repo) = new_repo();
        fs::write(dir.path().join(".gitignore"), "secret.txt\n").unwrap();
        fs::write(dir.path().join("secret.txt"), "hidden\n").unwrap();
        let changes = git_changes(dir.path().to_string_lossy().into_owned()).unwrap();
        assert_eq!(changes.iter().map(|c| c.path.as_str()).collect::<Vec<_>>(), vec![".gitignore"]);
    }

    #[test]
    fn long_diffs_are_cut() {
        let text = cap_text("é".repeat(MAX_DIFF_BYTES));
        assert!(text.ends_with(CUT_NOTE));
        assert!(text.len() <= MAX_DIFF_BYTES + CUT_NOTE.len());
    }
}
