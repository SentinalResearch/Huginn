//! `sessions` module, Rust half: remembers each project's working state between launches, and
//! logs work sessions.
//!
//! What is kept, per project folder:
//! - **state**: small JSON blobs by key ("mentor" conversation, "planner" conversation, "tabs"
//!   open files and panels). The UI owns their shape; this file only stores text.
//! - **work sessions**: when the person started and last worked on the project, for "Time" on
//!   the Project page and "sessions" on the Close page.
//!
//! Where: one SQLite file, `sessions.sqlite`, in the app's data folder
//! (~/Library/Application Support/com.sentinalresearch.learneditor/). Never in the project folder:
//! chats and timings are personal learning data and stay on this Mac (design doc: "personal
//! learning data stays local"), while the plan, which belongs with the code, stays in the project.
//!
//! Saving before quitting (the UI saves a moment after each change): see quit.rs.
//!
//! All rusqlite calls are in this file. Full module docs: src/modules/sessions/README.md.

pub mod quit;

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};

/// File name of the database inside the app's data folder.
const DB_FILE: &str = "sessions.sqlite";

/// A gap longer than this between two "still working" signals ends a session: the app was
/// closed or the Mac slept, and that time should not count as work.
const SESSION_GAP_SECONDS: i64 = 15 * 60;

/// The open database, shared by all commands. Opened lazily on first use.
#[derive(Default)]
pub struct SessionStore {
    connection: Mutex<Option<Connection>>,
}

/// Totals for the Project and Close pages.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionStats {
    /// How many work sessions there have been.
    pub sessions: i64,
    /// Total time worked, in seconds.
    pub total_seconds: i64,
    /// When the latest session started, as seconds since 1970, or null if none.
    pub last_start: Option<i64>,
}

/// Returns the saved JSON text for `key` in project `root`, or null if nothing is saved.
///
/// Errors: the database can't be opened or read.
#[tauri::command]
pub fn session_state_get(app: AppHandle, store: State<'_, SessionStore>, root: String, key: String) -> Result<Option<String>, String> {
    with_db(&app, &store, |db| read_state(db, &root, &key))
}

/// Saves `json` under `key` for project `root`, replacing what was there.
///
/// Side effect: writes to the database. Errors: the database can't be opened or written.
#[tauri::command]
pub fn session_state_set(app: AppHandle, store: State<'_, SessionStore>, root: String, key: String, json: String) -> Result<(), String> {
    with_db(&app, &store, |db| write_state(db, &root, &key, &json))
}

/// Records that the person is working on `root` right now. Call when a project opens and then
/// about once a minute: it extends the current session, or starts a new one after a long gap.
///
/// Side effect: writes to the database. Errors: the database can't be opened or written.
#[tauri::command]
pub fn session_touch(app: AppHandle, store: State<'_, SessionStore>, root: String) -> Result<(), String> {
    with_db(&app, &store, |db| touch(db, &root, now_seconds()))
}

/// Totals for project `root`: number of sessions, time worked, latest start.
///
/// Errors: the database can't be opened or read.
#[tauri::command]
pub fn session_stats(app: AppHandle, store: State<'_, SessionStore>, root: String) -> Result<SessionStats, String> {
    with_db(&app, &store, |db| stats(db, &root))
}

/// Opens the database on first use, then runs `action` with it while holding the lock.
fn with_db<T>(app: &AppHandle, store: &SessionStore, action: impl FnOnce(&Connection) -> Result<T, String>) -> Result<T, String> {
    let mut guard = store.connection.lock().map_err(|_| "Session store is broken".to_string())?;
    if guard.is_none() {
        let folder = app.path().app_data_dir().map_err(|e| format!("Cannot find the app's data folder: {e}"))?;
        std::fs::create_dir_all(&folder).map_err(|e| format!("Cannot create the app's data folder: {e}"))?;
        *guard = Some(open(Connection::open(folder.join(DB_FILE)).map_err(|e| e.to_string())?)?);
    }
    action(guard.as_ref().expect("opened just above"))
}

/// Creates the tables if they don't exist yet. Safe to run on every open.
fn open(db: Connection) -> Result<Connection, String> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS project_state (
             root TEXT NOT NULL, key TEXT NOT NULL, json TEXT NOT NULL, updated INTEGER NOT NULL,
             PRIMARY KEY (root, key));
         CREATE TABLE IF NOT EXISTS work_session (
             id INTEGER PRIMARY KEY, root TEXT NOT NULL, started INTEGER NOT NULL, last_seen INTEGER NOT NULL);
         CREATE INDEX IF NOT EXISTS work_session_root ON work_session (root);",
    )
    .map_err(|e| format!("Cannot prepare the session store: {e}"))?;
    Ok(db)
}

/// Reads one state blob.
fn read_state(db: &Connection, root: &str, key: &str) -> Result<Option<String>, String> {
    db.query_row("SELECT json FROM project_state WHERE root = ?1 AND key = ?2", params![root, key], |row| row.get(0))
        .optional()
        .map_err(|e| e.to_string())
}

/// Writes (or replaces) one state blob.
fn write_state(db: &Connection, root: &str, key: &str, json: &str) -> Result<(), String> {
    db.execute(
        "INSERT INTO project_state (root, key, json, updated) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (root, key) DO UPDATE SET json = excluded.json, updated = excluded.updated",
        params![root, key, json, now_seconds()],
    )
    .map(|_| ())
    .map_err(|e| e.to_string())
}

/// Extends the project's latest session to `now`, or starts a new one if the last signal was
/// more than SESSION_GAP_SECONDS ago (or there is none).
fn touch(db: &Connection, root: &str, now: i64) -> Result<(), String> {
    let latest: Option<(i64, i64)> = db
        .query_row(
            "SELECT id, last_seen FROM work_session WHERE root = ?1 ORDER BY last_seen DESC LIMIT 1",
            params![root],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let result = match latest {
        Some((id, last_seen)) if now - last_seen <= SESSION_GAP_SECONDS => {
            db.execute("UPDATE work_session SET last_seen = ?1 WHERE id = ?2", params![now, id])
        }
        _ => db.execute("INSERT INTO work_session (root, started, last_seen) VALUES (?1, ?2, ?2)", params![root, now]),
    };
    result.map(|_| ()).map_err(|e| e.to_string())
}

/// Adds up a project's sessions.
fn stats(db: &Connection, root: &str) -> Result<SessionStats, String> {
    db.query_row(
        "SELECT COUNT(*), COALESCE(SUM(last_seen - started), 0), MAX(started) FROM work_session WHERE root = ?1",
        params![root],
        |row| Ok(SessionStats { sessions: row.get(0)?, total_seconds: row.get(1)?, last_start: row.get(2)? }),
    )
    .map_err(|e| e.to_string())
}

/// Seconds since 1970, the unit the database stores.
fn now_seconds() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A fresh in-memory database, as the app would have on first launch.
    fn db() -> Connection {
        open(Connection::open_in_memory().unwrap()).unwrap()
    }

    #[test]
    fn state_is_saved_per_project_and_key() {
        let db = db();
        assert_eq!(read_state(&db, "/p", "mentor").unwrap(), None);
        write_state(&db, "/p", "mentor", "[1]").unwrap();
        write_state(&db, "/p", "mentor", "[1,2]").unwrap();
        write_state(&db, "/q", "mentor", "[9]").unwrap();
        assert_eq!(read_state(&db, "/p", "mentor").unwrap().as_deref(), Some("[1,2]"));
        assert_eq!(read_state(&db, "/q", "mentor").unwrap().as_deref(), Some("[9]"));
    }

    #[test]
    fn touches_close_together_make_one_session_and_a_long_gap_starts_another() {
        let db = db();
        touch(&db, "/p", 1_000).unwrap();
        touch(&db, "/p", 1_060).unwrap();
        touch(&db, "/p", 1_120).unwrap();
        touch(&db, "/p", 1_120 + SESSION_GAP_SECONDS + 1).unwrap();
        let totals = stats(&db, "/p").unwrap();
        assert_eq!(totals.sessions, 2);
        assert_eq!(totals.total_seconds, 120);
        assert_eq!(totals.last_start, Some(1_120 + SESSION_GAP_SECONDS + 1));
    }

    #[test]
    fn a_project_without_sessions_has_zero_totals() {
        assert_eq!(stats(&db(), "/none").unwrap(), SessionStats { sessions: 0, total_seconds: 0, last_start: None });
    }
}
