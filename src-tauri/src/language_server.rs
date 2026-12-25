//! `language_server` module, Rust half: runs basedpyright (a Python language server) for the
//! open project and passes its messages to and from the UI.
//!
//! Why: hover, go to definition, rename, completions, type errors and go to symbol for Python
//! come from basedpyright, the open-source Pyright fork. It speaks the Language Server Protocol
//! (LSP) over standard input and output. This half only starts the program and moves whole
//! messages; it never reads them. The UI half (src/modules/language_server/) speaks the protocol
//! and shows the answers in Monaco.
//!
//! How: `language_server_start` finds `basedpyright-langserver` the way the checks module finds
//! Ruff (the project's `.venv`, the project's Python, then the search path, which ends with
//! Huginn's own tools environment, ~/Library/Application Support/Huginn/tools/bin, where the
//! Setup check installs it when there is no uv and no project environment), runs it with
//! `--stdio` in the project folder, and starts a thread that reads its messages (message_framing.rs) and
//! emits each one to the UI as a `language-server-message` event. `language_server_send` writes
//! one message to it. Only one server runs at a time, for the open project. Nothing here
//! installs anything or touches the network; a missing server is reported with how to install it.
//!
//! Full module docs (both halves): src/modules/language_server/README.md.

use crate::checks::{find_project_tool, find_python};
use crate::message_framing as framing;
use serde::Serialize;
use std::io::{BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::Emitter;

/// The program basedpyright installs for editors (`pip install basedpyright`, into the project
/// or into Huginn's tools environment, or `uv tool install basedpyright` all put it on disk).
const SERVER_PROGRAM: &str = "basedpyright-langserver";

/// The event that carries one message from the server to the UI.
pub const MESSAGE_EVENT: &str = "language-server-message";
/// The event sent once when the server's output ends (it exited or was stopped).
pub const EXIT_EVENT: &str = "language-server-exit";

/// Shown when basedpyright is not installed. The UI shows it quietly in the footer.
const INSTALL_NOTE: &str = "Python smarts (hover, go to definition, rename, type errors) need basedpyright. Settings ▸ Setup check installs it with one click.";

/// Folders added to the server's PATH. An app opened from Finder gets a very short PATH, and an
/// npm-installed basedpyright is a Node script that must find `node`.
const EXTRA_PATH_DIRS: [&str; 2] = ["/opt/homebrew/bin", "/usr/local/bin"];

/// Numbers each server started during this app run, so events from an old server can be told apart.
static NEXT_SERVER_ID: AtomicU64 = AtomicU64::new(1);

/// The running server, if any. Tauri keeps it as shared state.
#[derive(Default)]
pub struct LanguageServers {
    current: Mutex<Option<Running>>,
}

/// One running server process.
struct Running {
    id: u64,
    child: Child,
    stdin: ChildStdin,
}

impl Drop for Running {
    /// Stops the process when it is replaced or the app quits, so no server is left behind.
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// What `language_server_start` tells the UI.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StartResult {
    /// The new server's id (events carry it), or `None` when it could not start; `note` says why.
    pub id: Option<u64>,
    /// The Python the project uses, for the server's settings (so imports from `.venv` resolve).
    pub python: String,
    /// Why there is no server (not installed, failed to start), or `None`.
    pub note: Option<String>,
}

/// One message from the server, as the UI receives it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerMessage {
    /// Which server sent it (see `StartResult::id`).
    pub id: u64,
    /// The JSON text of one LSP message.
    pub json: String,
}

/// Starts basedpyright for the project at `root`, replacing any server running before.
///
/// Never fails: when the program is missing or cannot start, the result has no `id` and a `note`.
/// Side effects: starts a process and a reader thread; emits `MESSAGE_EVENT` for each message
/// and `EXIT_EVENT` (payload: the id) when the server's output ends.
#[tauri::command]
pub fn language_server_start(app: tauri::AppHandle, state: tauri::State<LanguageServers>, root: String) -> StartResult {
    let python = find_python(Path::new(&root));
    let python_text = python.path.to_string_lossy().into_owned();
    let Some(program) = find_project_tool(Path::new(&root), &python, SERVER_PROGRAM) else {
        return StartResult { id: None, python: python_text, note: Some(INSTALL_NOTE.to_string()) };
    };
    match spawn(&program, &root) {
        Ok((child, stdin, stdout)) => {
            let id = NEXT_SERVER_ID.fetch_add(1, Ordering::Relaxed);
            spawn_reader(app, id, stdout);
            if let Ok(mut current) = state.current.lock() {
                *current = Some(Running { id, child, stdin });
            }
            StartResult { id: Some(id), python: python_text, note: None }
        }
        Err(reason) => StartResult { id: None, python: python_text, note: Some(format!("basedpyright could not start: {reason}")) },
    }
}

/// Sends one LSP message (its JSON text) to the server with id `id`.
/// Errors: that server is no longer running, or writing to it failed (it just exited).
#[tauri::command]
pub fn language_server_send(state: tauri::State<LanguageServers>, id: u64, json: String) -> Result<(), String> {
    let mut current = state.current.lock().map_err(|_| "The language server state is broken".to_string())?;
    let running = current.as_mut().filter(|running| running.id == id).ok_or("The language server is not running")?;
    running.stdin.write_all(&framing::frame(&json)).and_then(|_| running.stdin.flush()).map_err(|e| format!("Cannot reach the language server: {e}"))
}

/// Stops the server with id `id`, if it is still the one running. A late "stop" for an older
/// server leaves the newer one alone. Side effect: kills the process.
#[tauri::command]
pub fn language_server_stop(state: tauri::State<LanguageServers>, id: u64) {
    let Ok(mut current) = state.current.lock() else { return };
    if current.as_ref().is_some_and(|running| running.id == id) {
        *current = None; // Dropping `Running` kills the process.
    }
}

/// Starts `program --stdio` in `root`, with pipes for its input and output.
/// Its error output is dropped: basedpyright logs there, and nobody reads it.
fn spawn(program: &Path, root: &str) -> std::io::Result<(Child, ChildStdin, std::process::ChildStdout)> {
    let mut child = Command::new(program)
        .arg("--stdio")
        .current_dir(root)
        .env("PATH", server_path(program))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let stdin = child.stdin.take().ok_or_else(|| std::io::Error::other("no input pipe"))?;
    let stdout = child.stdout.take().ok_or_else(|| std::io::Error::other("no output pipe"))?;
    Ok((child, stdin, stdout))
}

/// The PATH for the server: its own folder first, then the app's PATH, then `EXTRA_PATH_DIRS`.
fn server_path(program: &Path) -> std::ffi::OsString {
    let mut folders: Vec<PathBuf> = program.parent().map(Path::to_path_buf).into_iter().collect();
    if let Some(path) = std::env::var_os("PATH") {
        folders.extend(std::env::split_paths(&path));
    }
    folders.extend(EXTRA_PATH_DIRS.iter().map(PathBuf::from));
    std::env::join_paths(folders).unwrap_or_default()
}

/// Reads the server's messages on a background thread and emits each one to the UI.
/// When the output ends or breaks, emits `EXIT_EVENT` once and stops.
fn spawn_reader(app: tauri::AppHandle, id: u64, stdout: std::process::ChildStdout) {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        while let Ok(Some(json)) = framing::read_message(&mut reader) {
            // A failed emit only means the window is gone; keep draining so the server never blocks.
            let _ = app.emit(MESSAGE_EVENT, ServerMessage { id, json });
        }
        let _ = app.emit(EXIT_EVENT, id);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_server_path_starts_with_its_own_folder() {
        let path = server_path(Path::new("/Users/me/.local/bin/basedpyright-langserver"));
        let folders: Vec<PathBuf> = std::env::split_paths(&path).collect();
        assert_eq!(folders[0], PathBuf::from("/Users/me/.local/bin"));
        assert!(folders.contains(&PathBuf::from("/opt/homebrew/bin")));
    }

    /// Talks to a real basedpyright: starts it, sends `initialize`, and reads the answer.
    /// Run with: BASEDPYRIGHT=/path/to/basedpyright-langserver cargo test language_server -- --ignored
    #[test]
    #[ignore = "needs basedpyright installed; set BASEDPYRIGHT to its langserver program"]
    fn a_real_server_answers_initialize() {
        let program = PathBuf::from(std::env::var("BASEDPYRIGHT").expect("set BASEDPYRIGHT"));
        let dir = tempfile::tempdir().unwrap();
        let (mut child, mut stdin, stdout) = spawn(&program, &dir.path().to_string_lossy()).unwrap();
        let initialize = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"processId":null,"rootUri":null,"capabilities":{}}}"#;
        stdin.write_all(&framing::frame(initialize)).unwrap();
        stdin.flush().unwrap();
        let mut reader = BufReader::new(stdout);
        // The server may log first (window/logMessage); wait for the answer to id 1.
        let answer = std::iter::from_fn(|| framing::read_message(&mut reader).ok().flatten())
            .find(|json| json.contains(r#""id":1"#))
            .expect("no answer to initialize");
        assert!(answer.contains("capabilities"), "{answer}");
        let _ = child.kill();
    }
}
