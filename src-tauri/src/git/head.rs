//! `git` module, Rust half: small read-only facts about the last commit, for the Code screen:
//! a file's text as it was committed (for the gutter's changed-line marks), and how many
//! commits the branch is ahead of its upstream (for the "main ↑1" label).
//!
//! Read-only and local: nothing here writes or uses the network. "Ahead" compares with the
//! upstream as last fetched; this module never fetches.

use git2::{BranchType, Repository};
use std::path::Path;

/// Most bytes of committed text returned. The gutter only needs text a person edits by hand.
const MAX_HEAD_TEXT_BYTES: usize = 2 * 1024 * 1024;

/// The text of `path` as it is in the last commit, or `None` when there is no repository, no
/// commit yet, the file is not in it, or it is binary or very large.
///
/// `path` may be absolute (inside `root`) or relative to the repository's folder.
/// Never fails: every "can't tell" is `None`, and the gutter then shows no marks.
#[tauri::command(async)]
pub fn git_head_text(root: String, path: String) -> Option<String> {
    let repo = Repository::open(&root).ok()?;
    let relative = relative_path(&repo, &path)?;
    let tree = repo.head().ok()?.peel_to_tree().ok()?;
    let entry = tree.get_path(&relative).ok()?;
    let blob = repo.find_blob(entry.id()).ok()?;
    if blob.is_binary() || blob.size() > MAX_HEAD_TEXT_BYTES {
        return None;
    }
    String::from_utf8(blob.content().to_vec()).ok()
}

/// How many commits the current branch has that its upstream does not; 0 when there is no
/// repository, no branch, or no upstream. Never fails.
#[tauri::command(async)]
pub fn git_ahead(root: String) -> u32 {
    ahead_of_upstream(&root).unwrap_or(0)
}

/// The work of `git_ahead`; `None` for any of the "nothing to compare" cases.
fn ahead_of_upstream(root: &str) -> Option<u32> {
    let repo = Repository::open(root).ok()?;
    let head = repo.head().ok()?;
    let name = head.shorthand()?.to_string();
    let branch = repo.find_branch(&name, BranchType::Local).ok()?;
    let upstream = branch.upstream().ok()?;
    let local_id = head.target()?;
    let upstream_id = upstream.get().target()?;
    let (ahead, _behind) = repo.graph_ahead_behind(local_id, upstream_id).ok()?;
    Some(ahead as u32)
}

/// `path` relative to the repository's working folder. The UI sends absolute paths from the
/// file tree; the folder is canonicalized on both sides because macOS temp folders and
/// symlinked homes can name the same place two ways.
fn relative_path(repo: &Repository, path: &str) -> Option<std::path::PathBuf> {
    let path = Path::new(path);
    if path.is_relative() {
        return Some(path.to_path_buf());
    }
    let workdir = repo.workdir()?;
    if let Ok(inside) = path.strip_prefix(workdir) {
        return Some(inside.to_path_buf());
    }
    let workdir = workdir.canonicalize().ok()?;
    let path = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    path.strip_prefix(&workdir).ok().map(Path::to_path_buf)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::test_support::{commit_all, new_repo};
    use std::fs;

    #[test]
    fn reads_the_committed_text_not_the_edited_one() {
        let (dir, repo) = new_repo();
        let root = dir.path().to_string_lossy().into_owned();
        fs::write(dir.path().join("habits.py"), "a = 1\n").unwrap();
        assert_eq!(git_head_text(root.clone(), "habits.py".into()), None); // No commit yet.

        commit_all(&repo, "first");
        fs::write(dir.path().join("habits.py"), "a = 2\n").unwrap();
        let absolute = dir.path().join("habits.py").to_string_lossy().into_owned();
        assert_eq!(git_head_text(root.clone(), absolute).as_deref(), Some("a = 1\n"));
        assert_eq!(git_head_text(root, "new.py".into()), None);
    }

    #[test]
    fn no_upstream_means_zero_ahead() {
        let (dir, repo) = new_repo();
        fs::write(dir.path().join("a.py"), "x\n").unwrap();
        commit_all(&repo, "first");
        assert_eq!(git_ahead(dir.path().to_string_lossy().into_owned()), 0);
        assert_eq!(git_ahead("/no/such/folder".into()), 0);
    }

    #[test]
    fn counts_commits_the_upstream_lacks() {
        let (dir, repo) = new_repo();
        fs::write(dir.path().join("a.py"), "x\n").unwrap();
        commit_all(&repo, "first");
        // Pretend a remote "origin" has the first commit, then commit once more locally.
        let first = repo.head().unwrap().target().unwrap();
        repo.reference("refs/remotes/origin/main", first, true, "test").unwrap();
        let name = repo.head().unwrap().shorthand().unwrap().to_string();
        let mut config = repo.config().unwrap();
        config.set_str(&format!("branch.{name}.remote"), "origin").unwrap();
        config.set_str(&format!("branch.{name}.merge"), "refs/heads/main").unwrap();
        repo.remote("origin", "https://example.invalid/repo.git").unwrap();
        fs::write(dir.path().join("a.py"), "y\n").unwrap();
        commit_all(&repo, "second");

        assert_eq!(git_ahead(dir.path().to_string_lossy().into_owned()), 1);
    }
}
