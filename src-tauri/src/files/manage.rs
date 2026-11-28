//! `files` module: the file tree's right-click actions: new folder, rename, move to Trash,
//! reveal in Finder. (New files use `write_file` in files.rs, which also creates folders.)
//!
//! Nothing here deletes for good: "Delete" moves to the macOS Trash (the `trash` crate uses
//! Finder's own NSFileManager call), so the person can put it back. Renaming never replaces an
//! existing file. Full module docs: src/modules/files/README.md.

use std::fs;
use std::path::Path;
use std::process::Command;

/// Creates the folder at `path` (and any missing parents).
///
/// Errors: something already exists there, or the folder can't be created.
#[tauri::command]
pub fn create_dir(path: String) -> Result<(), String> {
    if Path::new(&path).exists() {
        return Err(format!("{} already exists.", name_of(&path)));
    }
    fs::create_dir_all(&path).map_err(|e| format!("Cannot create folder {path}: {e}"))
}

/// Renames or moves `from` to `to`. Refuses when `to` already exists, so nothing is replaced.
///
/// Side effect: changes the disk. Errors: `to` exists, `from` is missing, or the move fails.
#[tauri::command]
pub fn rename_path(from: String, to: String) -> Result<(), String> {
    if Path::new(&to).exists() {
        return Err(format!("{} already exists.", name_of(&to)));
    }
    if let Some(parent) = Path::new(&to).parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder {}: {e}", parent.display()))?;
    }
    fs::rename(&from, &to).map_err(|e| format!("Cannot rename {}: {e}", name_of(&from)))
}

/// Moves `path` (a file or a folder) to the macOS Trash, where it can be put back.
///
/// Side effect: the item leaves the project. Errors: it is missing or can't be moved.
#[tauri::command]
pub fn trash_path(path: String) -> Result<(), String> {
    trash::delete(&path).map_err(|e| format!("Cannot move {} to the Trash: {e}", name_of(&path)))
}

/// Shows `path` selected in a Finder window (`open -R`).
///
/// Errors: Finder could not be asked (for example the path is missing).
#[tauri::command]
pub fn reveal_in_finder(path: String) -> Result<(), String> {
    let status = Command::new("open").arg("-R").arg(&path).status().map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("Finder could not show {}.", name_of(&path)))
    }
}

/// The last part of a path, for messages.
fn name_of(path: &str) -> String {
    Path::new(path).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_folders_but_not_over_existing_ones() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("a/b").to_string_lossy().into_owned();
        create_dir(folder.clone()).unwrap();
        assert!(Path::new(&folder).is_dir());
        assert!(create_dir(folder).unwrap_err().contains("already exists"));
    }

    #[test]
    fn renames_without_replacing() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("a.py");
        let b = dir.path().join("sub/b.py");
        fs::write(&a, "x").unwrap();
        rename_path(a.to_string_lossy().into_owned(), b.to_string_lossy().into_owned()).unwrap();
        assert_eq!(fs::read_to_string(&b).unwrap(), "x");

        fs::write(&a, "y").unwrap();
        let refused = rename_path(a.to_string_lossy().into_owned(), b.to_string_lossy().into_owned());
        assert!(refused.unwrap_err().contains("already exists"));
        assert_eq!(fs::read_to_string(&b).unwrap(), "x");
    }
}
