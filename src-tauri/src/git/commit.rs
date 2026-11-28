//! `git` module, Rust half: makes a commit from the files the person ticked on the Commit page.
//!
//! "Exactly these files": the commit is built from the last commit plus the chosen files as
//! they are on disk, in a separate in-memory index. So anything the person staged earlier with
//! the git command line is neither committed by surprise nor lost: it stays staged.
//! Local only: it never pushes and never uses the network. Called by the `git_commit` command.

use super::changes::{changes_in, head_tree};
use git2::{Index, IndexEntry, IndexTime, Oid, Repository, Signature};
use std::collections::HashSet;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

/// File modes git stores: a normal file, a runnable one, and a symbolic link.
const MODE_FILE: u32 = 0o100644;
const MODE_EXECUTABLE: u32 = 0o100755;
const MODE_SYMLINK: u32 = 0o120000;

/// Name and email used when git has no `user.name` / `user.email` set, so the very first
/// commit on a new Mac still works. The person can set their own with `git config`.
const FALLBACK_NAME: &str = "Learner";
const FALLBACK_EMAIL_DOMAIN: &str = "localhost";

/// Commits the files at `paths` (relative to `root`, as `git_changes` lists them) with
/// `message`, on the current branch. Works in a new repository with no commits yet.
///
/// Returns the new commit's short hash, e.g. "3f2a91c".
/// Side effects: writes objects and the commit into `.git`, moves the branch, and updates the
/// staging area for those paths. Never pushes.
/// Errors: not a repository, no paths, an empty message, or git cannot write.
#[tauri::command(async)]
pub fn git_commit(root: String, paths: Vec<String>, message: String) -> Result<String, String> {
    let message = message.trim();
    if message.is_empty() {
        return Err("Write a message first: one line saying what this commit does.".to_string());
    }
    if paths.is_empty() {
        return Err("Choose at least one file to commit.".to_string());
    }
    let repo = Repository::open(&root).map_err(|_| format!("{root} is not a git repository."))?;
    commit_paths(&repo, &paths, message).map_err(|e| format!("Could not commit: {e}"))
}

/// Does the work of `git_commit` on an open repository.
fn commit_paths(repo: &Repository, paths: &[String], message: &str) -> Result<String, git2::Error> {
    let workdir = repo.workdir().ok_or_else(|| git2::Error::from_str("this repository has no working folder"))?.to_path_buf();
    // A renamed file also needs its old path removed, which only the change list knows.
    let chosen: HashSet<&str> = paths.iter().map(String::as_str).collect();
    let old_paths: Vec<String> = changes_in(repo)?.into_iter().filter(|c| chosen.contains(c.path.as_str())).filter_map(|c| c.old_path).collect();

    let head_tree = head_tree(repo)?;
    let mut index = Index::new()?;
    if let Some(tree) = &head_tree {
        index.read_tree(tree)?;
    }
    for path in paths {
        put_in_index(repo, &mut index, &workdir, path)?;
    }
    for old_path in &old_paths {
        let _ = index.remove(Path::new(old_path), 0); // Already gone is fine.
    }
    let tree = repo.find_tree(index.write_tree_to(repo)?)?;

    let signature = signature(repo)?;
    let parent = match &head_tree {
        Some(_) => Some(repo.head()?.peel_to_commit()?),
        None => None,
    };
    let parents: Vec<&git2::Commit> = parent.iter().collect();
    // "HEAD" moves the current branch; in a new repository it creates the branch.
    let commit_id = repo.commit(Some("HEAD"), &signature, &signature, message, &tree, &parents)?;

    update_staging_area(repo, paths, &old_paths)?;
    short_hash(repo, commit_id)
}

/// Puts `path` into `index` exactly as it is on disk, or removes it when the file is gone.
fn put_in_index(repo: &Repository, index: &mut Index, workdir: &Path, path: &str) -> Result<(), git2::Error> {
    let full = workdir.join(path);
    let Ok(metadata) = std::fs::symlink_metadata(&full) else {
        let _ = index.remove(Path::new(path), 0); // A deleted file: drop it from the commit.
        return Ok(());
    };
    let (bytes, mode) = if metadata.file_type().is_symlink() {
        let target = std::fs::read_link(&full).map_err(io_error)?;
        (target.to_string_lossy().into_owned().into_bytes(), MODE_SYMLINK)
    } else {
        // Any "run" permission bit makes git store the file as runnable.
        let executable = metadata.permissions().mode() & 0o111 != 0;
        (std::fs::read(&full).map_err(io_error)?, if executable { MODE_EXECUTABLE } else { MODE_FILE })
    };
    let id = repo.blob(&bytes)?;
    index.add(&entry_for(path, id, mode, bytes.len()))
}

/// An index entry for a blob. Times and device numbers only speed up `git status` in the real
/// staging area; this index is thrown away after the commit, so they stay zero.
fn entry_for(path: &str, id: Oid, mode: u32, size: usize) -> IndexEntry {
    IndexEntry {
        ctime: IndexTime::new(0, 0),
        mtime: IndexTime::new(0, 0),
        dev: 0,
        ino: 0,
        mode,
        uid: 0,
        gid: 0,
        file_size: size as u32,
        id,
        flags: 0, // `Index::add` fills in the path length.
        flags_extended: 0,
        path: path.as_bytes().to_vec(),
    }
}

/// Makes the real staging area agree with the new commit for the committed paths, so
/// `git status` and the file tree show them as clean. Other staged files are left alone.
fn update_staging_area(repo: &Repository, paths: &[String], old_paths: &[String]) -> Result<(), git2::Error> {
    let workdir = repo.workdir().map(Path::to_path_buf).unwrap_or_default();
    let mut staging = repo.index()?;
    for path in paths {
        if workdir.join(path).symlink_metadata().is_ok() {
            staging.add_path(Path::new(path))?;
        } else {
            let _ = staging.remove_path(Path::new(path));
        }
    }
    for old_path in old_paths {
        let _ = staging.remove_path(Path::new(old_path));
    }
    staging.write()
}

/// The author from git's settings (`user.name`, `user.email`), or a local fallback.
fn signature(repo: &Repository) -> Result<Signature<'static>, git2::Error> {
    if let Ok(signature) = repo.signature() {
        return Ok(signature);
    }
    let user = std::env::var("USER").unwrap_or_else(|_| "learner".to_string());
    Signature::now(FALLBACK_NAME, &format!("{user}@{FALLBACK_EMAIL_DOMAIN}"))
}

/// The short form of a commit id that git itself would print.
fn short_hash(repo: &Repository, id: Oid) -> Result<String, git2::Error> {
    let object = repo.find_object(id, None)?;
    Ok(object.short_id()?.as_str().unwrap_or_default().to_string())
}

/// Turns a file-reading error into a git error, so one error type flows through.
fn io_error(error: std::io::Error) -> git2::Error {
    git2::Error::from_str(&error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::test_support::{commit_all, new_repo};
    use std::fs;

    fn root_of(dir: &tempfile::TempDir) -> String {
        dir.path().to_string_lossy().into_owned()
    }

    #[test]
    fn the_first_commit_holds_only_the_chosen_files() {
        let (dir, repo) = new_repo();
        fs::write(dir.path().join("main.py"), "print(1)\n").unwrap();
        fs::write(dir.path().join("draft.py"), "wip\n").unwrap();

        let hash = git_commit(root_of(&dir), vec!["main.py".into()], "Add main".into()).unwrap();

        assert!(hash.len() >= 7);
        let head = repo.head().unwrap().peel_to_commit().unwrap();
        assert_eq!(head.message(), Some("Add main"));
        assert!(head.tree().unwrap().get_path(Path::new("main.py")).is_ok());
        assert!(head.tree().unwrap().get_path(Path::new("draft.py")).is_err());
        let left: Vec<String> = changes_in(&repo).unwrap().into_iter().map(|c| c.path).collect();
        assert_eq!(left, vec!["draft.py".to_string()]);
    }

    #[test]
    fn edits_and_deletions_are_committed() {
        let (dir, repo) = new_repo();
        fs::write(dir.path().join("a.py"), "a = 1\n").unwrap();
        fs::write(dir.path().join("b.py"), "b = 1\n").unwrap();
        commit_all(&repo, "first");
        fs::write(dir.path().join("a.py"), "a = 2\n").unwrap();
        fs::remove_file(dir.path().join("b.py")).unwrap();

        git_commit(root_of(&dir), vec!["a.py".into(), "b.py".into()], "Change a, drop b".into()).unwrap();

        let tree = repo.head().unwrap().peel_to_tree().unwrap();
        assert!(tree.get_path(Path::new("b.py")).is_err());
        assert_eq!(repo.head().unwrap().peel_to_commit().unwrap().parent_count(), 1);
        assert!(changes_in(&repo).unwrap().is_empty());
    }

    #[test]
    fn an_empty_message_or_no_files_is_refused() {
        let (dir, _repo) = new_repo();
        assert!(git_commit(root_of(&dir), vec!["x.py".into()], "  ".into()).is_err());
        assert!(git_commit(root_of(&dir), vec![], "Message".into()).is_err());
    }
}
