//! `files` module, Rust half: list a folder, read a file, save a file. `manage.rs` adds create,
//! rename and trash; `watch.rs` tells the UI when files in the open project change on disk.
//!
//! Used by the UI's file tree and editor through the commands below.
//! Full module docs (both halves): src/modules/files/README.md.
//!
//! Errors are returned as plain `String` messages. The UI only shows them to the person,
//! so a richer error type would add code without helping anyone.

use serde::Serialize;

pub mod manage;
pub mod watch;
use std::fs;
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

/// Folder names the file tree never shows. `.git` is git's internal data, not project code,
/// and showing it would only confuse a learner.
const HIDDEN_FOLDERS: [&str; 1] = [".git"];

/// One item in a folder listing, as the UI receives it.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    /// File or folder name, for example `main.py`.
    pub name: String,
    /// Absolute path, used as the item's id and to open it.
    pub path: String,
    /// True for folders, false for files.
    pub is_dir: bool,
}

/// Lists the direct children of the folder at `path`: folders first, then files,
/// each group sorted by name, ignoring case.
///
/// Only one level is read. The file tree asks again when the person expands a folder,
/// so opening a huge project stays fast.
///
/// Errors: the folder does not exist or cannot be read.
#[tauri::command]
pub fn list_dir(path: String) -> Result<Vec<DirEntry>, String> {
    let reader = fs::read_dir(&path).map_err(|e| format!("Cannot open folder {path}: {e}"))?;

    let mut entries: Vec<DirEntry> = reader
        // Skip single entries we cannot read (for example a broken link) instead of failing the whole folder.
        .filter_map(|entry| entry.ok())
        .map(|entry| DirEntry {
            name: entry.file_name().to_string_lossy().into_owned(),
            path: entry.path().to_string_lossy().into_owned(),
            is_dir: entry.path().is_dir(),
        })
        .filter(|entry| !(entry.is_dir && HIDDEN_FOLDERS.contains(&entry.name.as_str())))
        .collect();

    // `!is_dir` is false for folders, and false sorts before true, so folders come first.
    entries.sort_by_key(|entry| (!entry.is_dir, entry.name.to_lowercase()));
    Ok(entries)
}

/// Returns the full text of the file at `path`.
///
/// Errors: the file is missing, unreadable, or not valid UTF-8 text (for example an image).
#[tauri::command]
pub fn read_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("Cannot read {path}: {e}"))
}

/// Saves `contents` to the file at `path`, replacing what was there.
///
/// The save is all-or-nothing: the text goes into a hidden file next to the target first, which
/// then takes the target's place in one step (a rename). Anyone reading the file, or the app after
/// a crash or power cut, sees either the old contents or the new ones, never half of each. A plain
/// `fs::write` empties the file before writing, and a half-written `project.plan.json` used to
/// look like "no plan yet", so the next save replaced the person's plan with a new one.
///
/// Side effect: writes to disk, creating any missing parent folders. The file keeps its
/// permissions (an executable script stays executable).
/// Errors: a folder cannot be created or the file is not writable.
#[tauri::command]
pub fn write_file(path: String, contents: String) -> Result<(), String> {
    let target = Path::new(&path);
    // Create missing folders first: the Plan screen creates planned files such as
    // tests/test_habits.py before the tests/ folder exists.
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder {}: {e}", parent.display()))?;
    }
    // A rename would replace a symbolic link with a plain file, so links are written through.
    let is_link = fs::symlink_metadata(target).map(|m| m.file_type().is_symlink()).unwrap_or(false);
    if is_link {
        return fs::write(target, contents).map_err(|e| format!("Cannot save {path}: {e}"));
    }
    write_whole(target, &contents).map_err(|e| format!("Cannot save {path}: {e}"))
}

/// Counts temporary files made by this app run, so two saves at once never share one.
static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Writes `contents` to a temporary file beside `target`, then renames it over `target`.
/// Why: see `write_file`. The temporary file is removed again if anything fails.
fn write_whole(target: &Path, contents: &str) -> std::io::Result<()> {
    let name = target.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let number = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    // Hidden (leading dot) and in the same folder: a rename is only one step within one disk.
    let temporary = target.with_file_name(format!(".{name}.huginn-save-{}-{number}", std::process::id()));
    let result = (|| {
        let mut file = fs::File::create(&temporary)?;
        file.write_all(contents.as_bytes())?;
        // Make sure the bytes are on disk before the rename makes them the real file.
        file.sync_all()?;
        if let Ok(old) = fs::metadata(target) {
            fs::set_permissions(&temporary, old.permissions())?;
        }
        fs::rename(&temporary, target)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

// Tests double as examples of how each command behaves.
#[cfg(test)]
mod tests {
    use super::*;

    /// Helper: the path of `name` inside `dir`, as the String the commands take.
    fn path_in(dir: &tempfile::TempDir, name: &str) -> String {
        dir.path().join(name).to_string_lossy().into_owned()
    }

    #[test]
    fn list_dir_puts_folders_first_and_hides_git() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("b.py"), "").unwrap();
        fs::write(dir.path().join("A.py"), "").unwrap();
        fs::create_dir(dir.path().join("src")).unwrap();
        fs::create_dir(dir.path().join(".git")).unwrap();

        let names: Vec<String> = list_dir(dir.path().to_string_lossy().into_owned())
            .unwrap()
            .into_iter()
            .map(|entry| entry.name)
            .collect();

        assert_eq!(names, vec!["src", "A.py", "b.py"]);
    }

    #[test]
    fn list_dir_reports_a_missing_folder() {
        let result = list_dir("/no/such/folder".to_string());
        assert!(result.unwrap_err().contains("Cannot open folder"));
    }

    #[test]
    fn write_then_read_returns_the_same_text() {
        let dir = tempfile::tempdir().unwrap();
        let file = path_in(&dir, "hello.py");

        write_file(file.clone(), "print('hi')\n".to_string()).unwrap();

        assert_eq!(read_file(file).unwrap(), "print('hi')\n");
    }

    #[test]
    fn write_file_never_shows_a_half_written_file() {
        // A reader checks the file over and over while it is saved again and again. Every read
        // must see the whole contents: before this was fixed, almost every read saw a cut file.
        let dir = tempfile::tempdir().unwrap();
        let file = path_in(&dir, "project.plan.json");
        let contents = "x".repeat(2_000_000);
        write_file(file.clone(), contents.clone()).unwrap();
        let reader_file = file.clone();
        let reader = std::thread::spawn(move || {
            (0..500).filter(|_| fs::read_to_string(&reader_file).map(|t| t.len()).unwrap_or(0) != 2_000_000).count()
        });
        for _ in 0..20 {
            write_file(file.clone(), contents.clone()).unwrap();
        }
        assert_eq!(reader.join().unwrap(), 0, "a read saw a half-written file");
        // No temporary files are left behind.
        let names: Vec<_> = fs::read_dir(dir.path()).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names, vec![std::ffi::OsString::from("project.plan.json")]);
    }

    #[cfg(unix)]
    #[test]
    fn write_file_keeps_the_file_permissions() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let file = path_in(&dir, "run.sh");
        write_file(file.clone(), "echo hi\n".to_string()).unwrap();
        fs::set_permissions(&file, fs::Permissions::from_mode(0o755)).unwrap();
        write_file(file.clone(), "echo bye\n".to_string()).unwrap();
        assert_eq!(fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o755);
        assert_eq!(read_file(file).unwrap(), "echo bye\n");
    }

    #[test]
    fn write_file_creates_missing_folders() {
        let dir = tempfile::tempdir().unwrap();
        let file = path_in(&dir, "tests/unit/test_hello.py");

        write_file(file.clone(), "x = 1\n".to_string()).unwrap();
        assert_eq!(read_file(file).unwrap(), "x = 1\n");
    }
}
