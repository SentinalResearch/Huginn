//! `files` module, Rust half: watches the open project folder and tells the UI when files change.
//!
//! Why: the file tree reads folders only when it opens them, so a file added from outside the
//! app (a `git pull` in the terminal panel, a copy in Finder, a script writing output) stayed
//! invisible until the window lost and regained focus. With a watcher, the tree catches up
//! within about half a second, even while the person keeps working in the app.
//!
//! How: the `notify` crate (through its small debouncer, `notify-debouncer-mini`) listens to
//! macOS FSEvents for the whole project. FSEvents is one cheap kernel feed per folder tree, not
//! one handle per file, so it costs almost nothing while nothing changes. Bursts (a clone, a
//! checkout of many files) are gathered into one batch per `DEBOUNCE`, and the UI gets a single
//! `files-changed` event per batch, never one per file.
//!
//! What is skipped (see `should_refresh`): tool folders (`.venv`, `__pycache__`…, the same list
//! as the UI's `paths.ts`), paths the project's `.gitignore` ignores, macOS's `.DS_Store`, the
//! hidden files our own saves pass through, and git's internal data except the few files that
//! change when a commit, checkout or pull happens (so git markers stay right too).
//!
//! Used by the UI's `watchFolder` / `onFilesChanged` (src/modules/files/api.ts), which the Code
//! screen starts for the open project. Full module docs: src/modules/files/README.md.

use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, DebouncedEventBatch, Debouncer};
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::Emitter;

/// The event the UI listens for. Its payload is the watched project folder's path, so a late
/// event from a project that was just closed can be told apart and ignored.
pub const FILES_CHANGED_EVENT: &str = "files-changed";

/// How long changes are gathered before the UI hears about them. Long enough that a clone or a
/// big checkout becomes a couple of refreshes instead of hundreds; short enough to feel instant.
const DEBOUNCE: Duration = Duration::from_millis(500);

/// Folders that hold tools' files, not the person's code. Kept the same as `IGNORED_FOLDERS`
/// in src/modules/files/paths.ts: the tree never opens these, so changes inside them (a
/// `pip install` writes thousands of files into `.venv`) can never change what is on screen.
const TOOL_FOLDERS: [&str; 7] = [".venv", "venv", "__pycache__", "node_modules", ".pytest_cache", ".ruff_cache", ".mypy_cache"];

/// Files inside `.git` that change when the project's history or staged files change (commit,
/// checkout, pull, `git add`). Everything else in `.git` (objects, logs, lock files) is noise.
const GIT_FILES_THAT_MATTER: [&str; 2] = ["HEAD", "index"];

/// Branch tips live here; a commit or pull moves one.
const GIT_BRANCH_FOLDER: &str = "refs/heads";

/// Part of the name of the hidden file `write_file` saves through (see `write_whole` in
/// files.rs). The rename that follows touches the real file, which does trigger a refresh.
const SAVE_TEMP_MARKER: &str = ".huginn-save-";

/// The one project folder being watched, if any. Tauri keeps it as shared state.
/// Dropping the debouncer stops its watcher and its thread.
#[derive(Default)]
pub struct FolderWatch {
    current: Mutex<Option<Watched>>,
}

/// A running watch: which folder, and the debouncer that keeps it alive.
struct Watched {
    root: PathBuf,
    _debouncer: Debouncer<RecommendedWatcher>,
}

/// Starts watching the project folder at `path` (and everything inside it), replacing any
/// folder watched before. Only one project is open at a time, so one watch is enough.
///
/// Side effects: starts an FSEvents watcher on a background thread; emits `files-changed`
/// (payload: `path`) to the UI after each batch of changes that matter.
/// Errors: the folder does not exist or macOS refuses to watch it.
#[tauri::command]
pub fn watch_folder(app: tauri::AppHandle, state: tauri::State<FolderWatch>, path: String) -> Result<(), String> {
    let root = canonical(&path);
    let ignores = GitIgnores::open(&root);
    let handler = move |result: DebounceEventResult| {
        let changed = match result {
            // The system dropped events (too many at once): we no longer know what changed.
            Ok(DebouncedEventBatch::Rescan) => true,
            Ok(DebouncedEventBatch::Events(events)) => events.iter().any(|event| should_refresh(&ignores.root, &event.path, |p| ignores.is_ignored(p))),
            // A kind of batch added in a later version of the crate: refresh to be safe.
            Ok(_) => true,
            // A watcher error is not something the person can act on; the focus refresh still works.
            Err(_) => false,
        };
        if changed {
            // A failed emit only means the window is gone; nothing to do.
            let _ = app.emit(FILES_CHANGED_EVENT, &path);
        }
    };
    let mut debouncer = new_debouncer(DEBOUNCE, handler).map_err(|e| format!("Cannot watch {}: {e}", root.display()))?;
    debouncer.watcher().watch(&root, RecursiveMode::Recursive).map_err(|e| format!("Cannot watch {}: {e}", root.display()))?;
    let mut current = state.current.lock().map_err(|_| "The folder watch is broken".to_string())?;
    *current = Some(Watched { root, _debouncer: debouncer });
    Ok(())
}

/// Stops watching `path`, if it is the folder being watched. A different path is left alone,
/// so a late "stop" for a project that was already replaced cannot stop the new one.
/// Side effect: stops the watcher thread.
#[tauri::command]
pub fn unwatch_folder(state: tauri::State<FolderWatch>, path: String) {
    let Ok(mut current) = state.current.lock() else { return };
    if current.as_ref().is_some_and(|watched| watched.root == canonical(&path)) {
        *current = None;
    }
}

/// The folder's real path, with links resolved. FSEvents reports real paths (on a Mac, `/tmp`
/// is really `/private/tmp`), so comparing against the path as typed would miss every change.
/// Falls back to the path as given when it cannot be resolved.
fn canonical(path: &str) -> PathBuf {
    std::fs::canonicalize(path).unwrap_or_else(|_| PathBuf::from(path))
}

/// Decides whether a change at `changed` can alter what the file tree or the git markers show
/// for the project at `root`. `is_ignored` answers for a path relative to `root` (the
/// project's `.gitignore`). Pure apart from `is_ignored`, so the tests can call it directly.
pub fn should_refresh(root: &Path, changed: &Path, is_ignored: impl Fn(&Path) -> bool) -> bool {
    let Ok(relative) = changed.strip_prefix(root) else { return false };
    let parts: Vec<&str> = relative.components().filter_map(|c| if let Component::Normal(name) = c { name.to_str() } else { None }).collect();
    // The root folder itself, or a name that is not valid text: refresh to be safe.
    let Some(first) = parts.first() else { return true };
    if *first == ".git" {
        return matters_in_git(&parts[1..]);
    }
    if parts.iter().any(|part| TOOL_FOLDERS.contains(part)) {
        return false;
    }
    let name = parts.last().copied().unwrap_or_default();
    if name == ".DS_Store" || name.contains(SAVE_TEMP_MARKER) {
        return false;
    }
    !is_ignored(relative)
}

/// True for the files inside `.git` (given as path parts after `.git`) that move on a commit,
/// checkout or pull.
fn matters_in_git(parts: &[&str]) -> bool {
    let inside = parts.join("/");
    GIT_FILES_THAT_MATTER.contains(&inside.as_str()) || inside.starts_with(&format!("{GIT_BRANCH_FOLDER}/"))
}

/// The project's `.gitignore` rules, through libgit2 (git2 is already used by the git module).
/// libgit2 notices edits to `.gitignore` files on its own, so the rules stay current.
struct GitIgnores {
    root: PathBuf,
    /// None when the project is not a git repository: then nothing counts as ignored.
    repo: Option<git2::Repository>,
}

impl GitIgnores {
    /// Opens the repository at `root`, if there is one.
    fn open(root: &Path) -> Self {
        GitIgnores { root: root.to_path_buf(), repo: git2::Repository::open(root).ok() }
    }

    /// True when `.gitignore` ignores `relative`. A failed lookup counts as not ignored, so an
    /// odd path refreshes the tree rather than being missed.
    fn is_ignored(&self, relative: &Path) -> bool {
        self.repo.as_ref().is_some_and(|repo| repo.is_path_ignored(relative).unwrap_or(false))
    }
}

// Tests double as examples of which changes refresh the tree.
#[cfg(test)]
mod tests {
    use super::*;

    /// Helper: asks `should_refresh` about `relative` inside a project at /p, with nothing gitignored.
    fn refreshes(relative: &str) -> bool {
        should_refresh(Path::new("/p"), &Path::new("/p").join(relative), |_| false)
    }

    #[test]
    fn a_new_project_file_refreshes() {
        assert!(refreshes("habits.py"));
        assert!(refreshes("tests/test_habits.py"));
        assert!(refreshes("data"));
    }

    #[test]
    fn tool_folders_and_mac_files_do_not() {
        assert!(!refreshes(".venv/lib/python3.12/site-packages/x.py"));
        assert!(!refreshes("src/__pycache__/habits.cpython-312.pyc"));
        assert!(!refreshes(".DS_Store"));
        assert!(!refreshes(".habits.py.huginn-save-123-0"));
    }

    #[test]
    fn only_git_files_that_move_on_commit_or_pull_refresh() {
        assert!(refreshes(".git/HEAD"));
        assert!(refreshes(".git/index"));
        assert!(refreshes(".git/refs/heads/main"));
        assert!(!refreshes(".git/objects/ab/cdef"));
        assert!(!refreshes(".git/index.lock"));
        assert!(!refreshes(".git/logs/HEAD"));
    }

    #[test]
    fn gitignored_paths_and_paths_outside_do_not() {
        let ignored = |p: &Path| p.starts_with("build");
        assert!(!should_refresh(Path::new("/p"), Path::new("/p/build/out.txt"), ignored));
        assert!(should_refresh(Path::new("/p"), Path::new("/p/main.py"), ignored));
        assert!(!should_refresh(Path::new("/p"), Path::new("/other/main.py"), ignored));
    }

    #[test]
    fn gitignore_rules_come_from_the_project() {
        let dir = tempfile::tempdir().unwrap();
        git2::Repository::init(dir.path()).unwrap();
        std::fs::write(dir.path().join(".gitignore"), "build/\n*.log\n").unwrap();
        let ignores = GitIgnores::open(dir.path());
        assert!(ignores.is_ignored(Path::new("run.log")));
        assert!(ignores.is_ignored(Path::new("build/out.txt")));
        assert!(!ignores.is_ignored(Path::new("main.py")));
    }

    #[test]
    fn a_folder_without_git_ignores_nothing() {
        let dir = tempfile::tempdir().unwrap();
        assert!(!GitIgnores::open(dir.path()).is_ignored(Path::new("run.log")));
    }

    #[test]
    fn a_file_copied_in_reaches_the_watcher() {
        // The real FSEvents feed, as watch_folder sets it up, minus the Tauri window.
        let dir = tempfile::tempdir().unwrap();
        let root = canonical(&dir.path().to_string_lossy());
        let (sender, receiver) = std::sync::mpsc::channel();
        let mut debouncer = new_debouncer(DEBOUNCE, move |result: DebounceEventResult| {
            let _ = sender.send(result);
        })
        .unwrap();
        debouncer.watcher().watch(&root, RecursiveMode::Recursive).unwrap();
        std::thread::sleep(Duration::from_millis(200)); // FSEvents needs a moment to start.
        std::fs::write(dir.path().join("copied.py"), "x = 1\n").unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(10);
        while std::time::Instant::now() < deadline {
            let Ok(Ok(DebouncedEventBatch::Events(events))) = receiver.recv_timeout(Duration::from_secs(1)) else { continue };
            if events.iter().any(|event| should_refresh(&root, &event.path, |_| false)) {
                return;
            }
        }
        panic!("the watcher never reported copied.py");
    }
}
