//! `model_settings` module, Rust half: saves and loads the person's model settings.
//!
//! The settings are one JSON file, `model-settings.json`, in the app's config folder
//! (on macOS: ~/Library/Application Support/com.sentinalresearch.learneditor/).
//! The UI owns the shape of the settings; this file only stores the text safely.
//! Full module docs: src/modules/model_settings/README.md.
//!
//! A plain JSON file is enough for a handful of settings. The learner profile and events will
//! use SQLite later, as planned in AGENTS.md.

use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

/// File name of the saved settings inside the app's config folder.
const SETTINGS_FILE: &str = "model-settings.json";

/// Returns the saved settings as JSON text, or `None` if nothing has been saved yet.
///
/// Errors: the config folder cannot be found, or the file exists but cannot be read.
#[tauri::command]
pub fn model_settings_load(app: AppHandle) -> Result<Option<String>, String> {
    read_settings(&settings_path(&app)?)
}

/// Saves `json` (the settings, as JSON text) to the settings file.
///
/// Side effect: creates the config folder if needed and writes the file.
/// Errors: `json` is not valid JSON, or the file cannot be written.
#[tauri::command]
pub fn model_settings_save(app: AppHandle, json: String) -> Result<(), String> {
    write_settings(&settings_path(&app)?, &json)
}

/// Full path of the settings file.
fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let folder = app.path().app_config_dir().map_err(|e| format!("Cannot find the settings folder: {e}"))?;
    Ok(folder.join(SETTINGS_FILE))
}

/// Reads the settings file; a missing file just means "use the defaults".
fn read_settings(path: &Path) -> Result<Option<String>, String> {
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(path).map(Some).map_err(|e| format!("Cannot read model settings: {e}"))
}

/// Checks that `json` is valid JSON, then writes it. Checking first means a bug in the UI can
/// never leave a broken file behind that would stop the app from loading its settings.
fn write_settings(path: &Path, json: &str) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(json).map_err(|e| format!("Settings are not valid JSON: {e}"))?;
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).map_err(|e| format!("Cannot create the settings folder: {e}"))?;
    }
    fs::write(path, json).map_err(|e| format!("Cannot save model settings: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_file_means_no_saved_settings() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(read_settings(&dir.path().join(SETTINGS_FILE)).unwrap(), None);
    }

    #[test]
    fn saved_settings_load_back_unchanged() {
        let dir = tempfile::tempdir().unwrap();
        // A nested folder that does not exist yet, as on first launch.
        let path = dir.path().join("config").join(SETTINGS_FILE);
        write_settings(&path, r#"{"endpoints":[]}"#).unwrap();
        assert_eq!(read_settings(&path).unwrap().as_deref(), Some(r#"{"endpoints":[]}"#));
    }

    #[test]
    fn invalid_json_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        assert!(write_settings(&dir.path().join(SETTINGS_FILE), "{oops").is_err());
    }
}
