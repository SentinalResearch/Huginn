//! `git` module: makes sure every project is a git repository.
//!
//! Git is part of how Huginn works, not an extra: commits are the mentor's checkpoints, the
//! file tree's markers and the editor's gutter marks come from git, and the Commit page and the
//! Close page's "everything committed" check need it. So every project gets git:
//! - new projects: `project_setup` calls `init_repo` when it creates the folder;
//! - existing folders: `git_ensure_repo` runs each time a project is opened.
//!
//! Starting git only adds a `.git` folder and a `.gitignore`; it never commits or changes the
//! person's files. The first commit is theirs to make on the Commit page.

use git2::{Repository, RepositoryInitOptions};
use serde::Serialize;
use std::fs;
use std::path::Path;

/// The branch name new repositories start on (instead of git's older default, "master").
const DEFAULT_BRANCH: &str = "main";

/// What a new repository's `.gitignore` holds: environments, caches and macOS litter.
/// For an existing `.gitignore`, only the missing lines are added at the end.
const IGNORED: [&str; 4] = [".venv/", ".conda/", "__pycache__/", ".DS_Store"];

/// What `git_ensure_repo` found or did.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EnsureResult {
    /// "existing" (already a repository), "created" (git was started now), "parent" (the folder
    /// is inside another repository, which is used as is), or "skipped" (not a project folder).
    pub status: &'static str,
    /// A short sentence for the person, or "".
    pub note: String,
}

/// Starts git in `root` if it isn't a repository yet, so every project can use commits.
///
/// Never starts a repository in the home folder or the disk's root (those aren't projects), and
/// never inside another repository (that one is used). Side effects: may create `.git` and add
/// lines to `.gitignore`. Errors: git can't be started there (for example, no write permission).
#[tauri::command]
pub fn git_ensure_repo(root: String) -> Result<EnsureResult, String> {
    let path = Path::new(&root);
    if Repository::open(path).is_ok() {
        return Ok(EnsureResult { status: "existing", note: String::new() });
    }
    if let Ok(parent) = Repository::discover(path) {
        let top = parent.workdir().map(|p| p.display().to_string()).unwrap_or_default();
        return Ok(EnsureResult { status: "parent", note: format!("Using the git repository in {top}.") });
    }
    if is_not_a_project(path) {
        return Ok(EnsureResult { status: "skipped", note: "Git was not started here: open a project folder instead.".into() });
    }
    init_repo(path)?;
    Ok(EnsureResult { status: "created", note: "Started git for this project, on branch main.".into() })
}

/// Creates a repository in `root` on branch `main`, and makes sure `.gitignore` lists the usual
/// folders. Used for new projects too (project_setup). Errors: git or the file write failed.
pub fn init_repo(root: &Path) -> Result<(), String> {
    let mut options = RepositoryInitOptions::new();
    options.initial_head(DEFAULT_BRANCH);
    Repository::init_opts(root, &options).map_err(|e| format!("Could not start git in the project: {e}"))?;
    ensure_gitignore(root)
}

/// Adds the lines of IGNORED that `.gitignore` doesn't have yet (creating the file if needed),
/// leaving everything the person wrote untouched.
fn ensure_gitignore(root: &Path) -> Result<(), String> {
    let file = root.join(".gitignore");
    let existing = fs::read_to_string(&file).unwrap_or_default();
    let present: Vec<&str> = existing.lines().map(str::trim).collect();
    let missing: Vec<&str> = IGNORED.iter().copied().filter(|line| !present.contains(line)).collect();
    if missing.is_empty() {
        return Ok(());
    }
    let separator = if existing.is_empty() || existing.ends_with('\n') { "" } else { "\n" };
    let text = format!("{existing}{separator}{}\n", missing.join("\n"));
    fs::write(&file, text).map_err(|e| format!("Could not write .gitignore: {e}"))
}

/// True for folders that are not projects: the disk's root and the person's home folder.
fn is_not_a_project(path: &Path) -> bool {
    let home = std::env::var_os("HOME").map(std::path::PathBuf::from);
    path.parent().is_none() || home.as_deref() == Some(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn starts_git_on_main_with_a_gitignore_once() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().to_string_lossy().into_owned();

        assert_eq!(git_ensure_repo(root.clone()).unwrap().status, "created");
        let repo = Repository::open(dir.path()).unwrap();
        assert_eq!(repo.head().err().map(|_| ()), Some(())); // No commits yet: HEAD is unborn…
        assert_eq!(repo.find_reference("HEAD").unwrap().symbolic_target(), Some("refs/heads/main")); // …on main.
        assert!(fs::read_to_string(dir.path().join(".gitignore")).unwrap().contains(".venv/"));

        assert_eq!(git_ensure_repo(root).unwrap().status, "existing");
    }

    #[test]
    fn keeps_the_persons_gitignore_and_adds_only_missing_lines() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join(".gitignore"), "data/\n.venv/").unwrap();
        init_repo(dir.path()).unwrap();
        let text = fs::read_to_string(dir.path().join(".gitignore")).unwrap();
        assert!(text.starts_with("data/\n.venv/\n"));
        assert_eq!(text.matches(".venv/").count(), 1);
        assert!(text.contains("__pycache__/"));
    }

    #[test]
    fn uses_a_parent_repository_instead_of_nesting_one() {
        let dir = tempfile::tempdir().unwrap();
        Repository::init(dir.path()).unwrap();
        let inner = dir.path().join("sub");
        fs::create_dir(&inner).unwrap();
        assert_eq!(git_ensure_repo(inner.to_string_lossy().into_owned()).unwrap().status, "parent");
        assert!(!inner.join(".git").exists());
    }
}
