//! `git` module, Rust half: git status for the file tree's markers, and (in the files below)
//! the changes and commits for the Commit page.
//!
//! - this file: `git_status`, `git_branch` (read-only);
//! - `git/changes.rs`: `git_changes`, what changed since the last commit, with diffs;
//! - `git/commit.rs`: `git_commit`, commits the files the person chose;
//! - `git/head.rs`: `git_head_text`, `git_ahead`, read-only facts about the last commit;
//! - `git/ensure.rs`: `git_ensure_repo` and `init_repo`, so every project has git.
//!
//! It never pushes, fetches or touches the network. All libgit2 calls (the `git2` crate) are
//! in these files. Full module docs (both halves): src/modules/git/README.md.

pub mod changes;
pub mod commit;
pub mod ensure;
pub mod head;

use git2::{Repository, Status, StatusOptions};
use serde::Serialize;

/// The status of one changed file, as the UI receives it.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileStatus {
    /// Absolute path of the file, matching the paths `files::list_dir` returns.
    pub path: String,
    /// One of `"new"`, `"modified"`, `"deleted"`, `"renamed"` or `"conflicted"`.
    pub status: &'static str,
}

/// Lists the files that differ from the last commit in the git repository at `root`.
///
/// Returns an empty list when `root` is not a git repository, because a project without
/// git is normal and the tree simply shows no markers.
/// Errors: `root` is a repository but git cannot read its status.
#[tauri::command]
pub fn git_status(root: String) -> Result<Vec<FileStatus>, String> {
    let repo = match Repository::open(&root) {
        Ok(repo) => repo,
        Err(_) => return Ok(Vec::new()),
    };

    let mut options = StatusOptions::new();
    // Show brand-new files too, and list each file inside a new folder rather than just the folder.
    options.include_untracked(true).recurse_untracked_dirs(true);

    let statuses = repo
        .statuses(Some(&mut options))
        .map_err(|e| format!("Cannot read git status in {root}: {e}"))?;

    // `workdir` is the project folder; git reports paths relative to it.
    let workdir = repo.workdir().unwrap_or(repo.path()).to_path_buf();

    let changed = statuses
        .iter()
        .filter_map(|entry| {
            let label = status_label(entry.status())?;
            let relative = entry.path()?;
            Some(FileStatus {
                path: workdir.join(relative).to_string_lossy().into_owned(),
                status: label,
            })
        })
        .collect();
    Ok(changed)
}

/// Returns the name of the current branch in the repository at `root`, for the toolbar.
///
/// Returns `None` when `root` is not a repository, or has no commits yet, or is on a detached
/// commit rather than a branch. None of these are errors: the toolbar simply shows no branch.
#[tauri::command]
pub fn git_branch(root: String) -> Option<String> {
    let repo = Repository::open(&root).ok()?;
    let head = repo.head().ok()?;
    if !head.is_branch() {
        return None;
    }
    head.shorthand().map(str::to_string)
}

/// Turns git's bit flags into one simple word, or `None` for files git ignores or that are unchanged.
///
/// Git can set several flags at once (for example staged and then edited again). We show
/// the one that matters most to a learner, checked in this order.
fn status_label(status: Status) -> Option<&'static str> {
    if status.is_conflicted() {
        Some("conflicted")
    } else if status.intersects(Status::WT_NEW | Status::INDEX_NEW) {
        Some("new")
    } else if status.intersects(Status::WT_DELETED | Status::INDEX_DELETED) {
        Some("deleted")
    } else if status.intersects(Status::WT_RENAMED | Status::INDEX_RENAMED) {
        Some("renamed")
    } else if status.intersects(Status::WT_MODIFIED | Status::INDEX_MODIFIED | Status::WT_TYPECHANGE | Status::INDEX_TYPECHANGE) {
        Some("modified")
    } else {
        None
    }
}

/// Helpers for the tests in this file and in `changes.rs` and `commit.rs`.
#[cfg(test)]
pub(crate) mod test_support {
    use git2::{IndexAddOption, Repository, Signature};

    /// A new, empty repository in a throwaway folder (kept alive by the returned `TempDir`).
    pub fn new_repo() -> (tempfile::TempDir, Repository) {
        let dir = tempfile::tempdir().unwrap();
        let repo = Repository::init(dir.path()).unwrap();
        (dir, repo)
    }

    /// Stages every file and commits it, like `git add -A && git commit`.
    pub fn commit_all(repo: &Repository, message: &str) {
        let mut index = repo.index().unwrap();
        index.add_all(["*"], IndexAddOption::DEFAULT, None).unwrap();
        index.update_all(["*"], None).unwrap();
        index.write().unwrap();
        let tree = repo.find_tree(index.write_tree().unwrap()).unwrap();
        let signature = Signature::now("Test", "test@example.com").unwrap();
        let parent = repo.head().ok().and_then(|head| head.peel_to_commit().ok());
        let parents: Vec<&git2::Commit> = parent.iter().collect();
        repo.commit(Some("HEAD"), &signature, &signature, message, &tree, &parents).unwrap();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn a_folder_without_git_has_no_changes() {
        let dir = tempfile::tempdir().unwrap();
        let result = git_status(dir.path().to_string_lossy().into_owned()).unwrap();
        assert!(result.is_empty());
    }

    #[test]
    fn a_new_file_is_reported_as_new() {
        let dir = tempfile::tempdir().unwrap();
        Repository::init(dir.path()).unwrap();
        fs::write(dir.path().join("main.py"), "print(1)\n").unwrap();

        let result = git_status(dir.path().to_string_lossy().into_owned()).unwrap();

        assert_eq!(result.len(), 1);
        assert!(result[0].path.ends_with("main.py"));
        assert_eq!(result[0].status, "new");
    }

    #[test]
    fn branch_is_known_only_after_the_first_commit() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().to_string_lossy().into_owned();
        assert_eq!(git_branch(root.clone()), None); // Not a repository.

        let repo = Repository::init(dir.path()).unwrap();
        assert_eq!(git_branch(root.clone()), None); // No commits yet.

        let signature = git2::Signature::now("Test", "test@example.com").unwrap();
        let tree_id = repo.index().unwrap().write_tree().unwrap();
        let tree = repo.find_tree(tree_id).unwrap();
        repo.commit(Some("HEAD"), &signature, &signature, "first", &tree, &[]).unwrap();
        assert!(git_branch(root).is_some());
    }

    #[test]
    fn labels_prefer_conflicts_over_edits() {
        assert_eq!(status_label(Status::CONFLICTED | Status::WT_MODIFIED), Some("conflicted"));
        assert_eq!(status_label(Status::WT_MODIFIED), Some("modified"));
        assert_eq!(status_label(Status::IGNORED), None);
    }
}
