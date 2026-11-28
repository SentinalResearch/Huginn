//! `files` module, Rust half: list a folder, read a file, save a file.
//!
//! Used by the UI's file tree and editor through the commands below.
//! Full module docs (both halves): src/modules/files/README.md.
//!
//! Errors are returned as plain `String` messages. The UI only shows them to the person,
//! so a richer error type would add code without helping anyone.

use serde::Serialize;

pub mod manage;
use std::fs;
use std::path::Path;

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
/// Side effect: writes to disk, creating any missing parent folders.
/// Errors: a folder cannot be created or the file is not writable.
#[tauri::command]
pub fn write_file(path: String, contents: String) -> Result<(), String> {
    // Create missing folders first: the Plan screen creates planned files such as
    // tests/test_habits.py before the tests/ folder exists.
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder {}: {e}", parent.display()))?;
    }
    fs::write(&path, contents).map_err(|e| format!("Cannot save {path}: {e}"))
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
    fn write_file_creates_missing_folders() {
        let dir = tempfile::tempdir().unwrap();
        let file = path_in(&dir, "tests/unit/test_hello.py");

        write_file(file.clone(), "x = 1\n".to_string()).unwrap();
        assert_eq!(read_file(file).unwrap(), "x = 1\n");
    }
}
