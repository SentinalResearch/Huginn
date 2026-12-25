//! `debugger` module, Rust half: finds debugpy, and passes messages between it and the UI.
//!
//! "Step through" runs the person's file in their own Terminal under debugpy (Microsoft's
//! debugger for Python, MIT; VS Code uses it), which listens on a port of this Mac.
//! - `debugger_prepare` picks the Python, checks the file can be read, finds its first line, and
//!   finds debugpy and a free port. The UI then types the command into the Terminal.
//! - `debugger_explain` says in plain words what each line of a file does, for the step bar.
//! - `debugger_connect` connects to that port and emits each message as a `debugger-message` event.
//! - `debugger_send` and `debugger_close` do what they say.
//!
//! Messages are the Debug Adapter Protocol: JSON framed like a language server's
//! (message_framing.rs). This half never looks inside; src/modules/debugger/ does.
//! debugpy listens on 127.0.0.1 only, so no other computer can reach it, and it takes one
//! connection: ours, right after it starts.
//!
//! debugpy is kept in Huginn's own folder, one copy per Python version (it has parts built for
//! each), so the person's environment stays as it is. The setup_check module installs it, on a
//! click. Full module docs: src/modules/debugger/README.md.

use crate::checks::{find_python, huginn_tools_dir, run_with_limit};
use crate::message_framing::{frame, read_message};
use serde::{Deserialize, Serialize};
use std::io::{BufReader, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Emitter;

/// The event that carries one message from debugpy to the UI.
pub const MESSAGE_EVENT: &str = "debugger-message";
/// The event sent once when a connection ends (the program finished or was stopped).
pub const EXIT_EVENT: &str = "debugger-exit";

/// Reads a file's first line of code with the project's Python (see the script's own header).
const FIRST_LINE_SCRIPT: &str = include_str!("debugger_first_line.py");
/// Runs the program under debugpy (see the script's own header).
const START_SCRIPT: &str = include_str!("debugger_start.py");
/// Says what each line of a file does (see the script's own header).
const EXPLAIN_SCRIPT: &str = include_str!("debugger_explain.py");
/// Longest either script may take. It is instant unless Python is broken.
const SCRIPT_TIME_LIMIT: Duration = Duration::from_secs(20);

/// How long to wait for debugpy to listen. It takes about a second; conda on a cold disk more.
const CONNECT_TIME_LIMIT: Duration = Duration::from_secs(20);
/// Pause between two tries to connect.
const CONNECT_RETRY: Duration = Duration::from_millis(100);

/// Numbers each connection during this app run, so events from an old one can be told apart.
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

/// The open connection, if any. Tauri keeps it as shared state.
#[derive(Default)]
pub struct Debuggers {
    current: Mutex<Option<Connection>>,
}

/// One connection to a running debugpy.
struct Connection {
    id: u64,
    stream: TcpStream,
}

impl Drop for Connection {
    /// Hangs up, which also ends the reader thread.
    fn drop(&mut self) {
        let _ = self.stream.shutdown(Shutdown::Both);
    }
}

/// Everything the UI needs to start stepping through a file.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preparation {
    /// The project's Python, as a full path.
    pub python: String,
    /// The script that runs a program under debugpy (`python <starter> <port> <file>`), or `None`
    /// when debugpy is not installed for this Python yet.
    pub starter: Option<String>,
    /// A port nothing uses now.
    pub port: u16,
    /// The first line that does something (1-based), where the program pauses first.
    pub first_line: u32,
}

/// What debugger_first_line.py prints.
#[derive(Deserialize)]
struct FirstLine {
    version: String,
    line: Option<u32>,
    error: Option<String>,
}

/// Gets everything ready to step through `path` in the project at `root`.
///
/// Side effects: runs the project's Python once to read (not run) the file, and writes
/// debugger_start.py into Huginn's debugpy folder.
/// Errors: a sentence for the person: no working Python, a syntax error, or a file with no code.
#[tauri::command(async)]
pub fn debugger_prepare(root: String, path: String) -> Result<Preparation, String> {
    let root = Path::new(&root);
    let python = find_python(root).path;
    let first = read_first_line(&python, root, &path)?;
    if let Some(error) = first.error {
        let place = first.line.map(|line| format!(" on line {line}")).unwrap_or_default();
        return Err(format!("Python can't read this file yet: {error}{place}. Fix that first, then step through it."));
    }
    let first_line = first.line.ok_or("There is no code in this file to step through yet.")?;
    let installed = debugpy_folder_for(&first.version).filter(|folder| folder.join("debugpy").is_dir());
    let starter = installed.map(|folder| write_starter(&folder)).transpose()?;
    Ok(Preparation {
        python: python.to_string_lossy().into_owned(),
        starter: starter.map(|file| file.to_string_lossy().into_owned()),
        port: free_port()?,
        first_line,
    })
}

/// Puts debugger_start.py beside the debugpy at `version_folder`: `…/Huginn/debugpy/start.py`.
/// Written each time, so an update of the app reaches it.
fn write_starter(version_folder: &Path) -> Result<PathBuf, String> {
    let starter = version_folder.with_file_name("start.py");
    std::fs::write(&starter, START_SCRIPT).map_err(|e| format!("Huginn could not write {}: {e}", starter.display()))?;
    Ok(starter)
}

/// What each line of the file at `path` does, in plain words: debugger_explain.py's JSON object,
/// from line number to `{ code, says, goes_into }`. The UI reads it.
///
/// Side effect: runs the project's Python once to read (not run) the file.
/// Errors: the file can't be read as Python. Stepping works without the words.
#[tauri::command(async)]
pub fn debugger_explain(root: String, path: String) -> Result<serde_json::Value, String> {
    let folder = Path::new(&root);
    explain_lines(&find_python(folder).path, folder, &path)
}

/// Runs debugger_explain.py on `path`.
fn explain_lines(python: &Path, folder: &Path, path: &str) -> Result<serde_json::Value, String> {
    let output = run_with_limit(python, &["-c", EXPLAIN_SCRIPT, path, &folder.to_string_lossy()], folder, SCRIPT_TIME_LIMIT)
        .map_err(|error| format!("Python could not start: {error}"))?;
    serde_json::from_str(&output.stdout).map_err(|_| format!("Python could not read the file. {}", output.stderr.trim()))
}

/// Runs debugger_first_line.py on `path`.
fn read_first_line(python: &Path, folder: &Path, path: &str) -> Result<FirstLine, String> {
    let output = run_with_limit(python, &["-c", FIRST_LINE_SCRIPT, path], folder, SCRIPT_TIME_LIMIT)
        .map_err(|error| format!("Python could not start: {error}"))?;
    serde_json::from_str(output.stdout.trim()).map_err(|_| format!("Python could not read the file. {}", output.stderr.trim()))
}

/// Where Huginn keeps debugpy for the Python at `python`. Used by setup_check to install it.
/// Side effect: runs that Python once to ask its version. Errors: it can't run, or no home folder.
pub fn debugpy_folder(python: &Path, folder: &Path) -> Result<PathBuf, String> {
    const ASK_VERSION: &str = "import sys; print('%d.%d' % sys.version_info[:2])";
    let output = run_with_limit(python, &["-c", ASK_VERSION], folder, SCRIPT_TIME_LIMIT).map_err(|error| format!("Python could not start: {error}"))?;
    debugpy_folder_for(output.stdout.trim()).ok_or_else(|| "Huginn could not find your home folder to keep debugpy in.".to_string())
}

/// `~/Library/Application Support/Huginn/debugpy/3.12` for "3.12", whether or not it exists.
fn debugpy_folder_for(version: &str) -> Option<PathBuf> {
    Some(huginn_tools_dir()?.parent()?.join("debugpy").join(version))
}

/// A port of this Mac that nothing uses. It is let go again at once, so debugpy can take it.
fn free_port() -> Result<u16, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| format!("No free port for the debugger: {e}"))?;
    listener.local_addr().map(|address| address.port()).map_err(|e| e.to_string())
}

/// Connects to the debugpy that is starting on `port`, replacing any older connection.
///
/// Returns the connection's id, carried by its events. Side effects: a reader thread, which
/// emits `MESSAGE_EVENT` for each message and `EXIT_EVENT` (payload: the id) at the end.
/// Errors: nothing listened within `CONNECT_TIME_LIMIT`.
#[tauri::command(async)]
pub fn debugger_connect(app: tauri::AppHandle, state: tauri::State<Debuggers>, port: u16) -> Result<u64, String> {
    let stream = connect(port, CONNECT_TIME_LIMIT)?;
    let reading = stream.try_clone().map_err(|e| format!("Cannot read from the debugger: {e}"))?;
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    *state.current.lock().map_err(|_| "The debugger's state is broken".to_string())? = Some(Connection { id, stream });
    std::thread::spawn(move || {
        let mut reader = BufReader::new(reading);
        while let Ok(Some(json)) = read_message(&mut reader) {
            // A failed emit only means the window is gone.
            let _ = app.emit(MESSAGE_EVENT, serde_json::json!({ "id": id, "json": json }));
        }
        let _ = app.emit(EXIT_EVENT, id);
    });
    Ok(id)
}

/// Tries `port` until something answers or `limit` has passed.
fn connect(port: u16, limit: Duration) -> Result<TcpStream, String> {
    let started = Instant::now();
    loop {
        if let Ok(stream) = TcpStream::connect(("127.0.0.1", port)) {
            let _ = stream.set_nodelay(true); // Small messages back and forth: don't wait to fill packets.
            return Ok(stream);
        }
        if started.elapsed() > limit {
            return Err("The program did not start. Look at the Terminal: something else may still be running there.".into());
        }
        std::thread::sleep(CONNECT_RETRY);
    }
}

/// Sends one message (its JSON text) on connection `id`. Errors: that connection has ended.
#[tauri::command]
pub fn debugger_send(state: tauri::State<Debuggers>, id: u64, json: String) -> Result<(), String> {
    let mut current = state.current.lock().map_err(|_| "The debugger's state is broken".to_string())?;
    let connection = current.as_mut().filter(|connection| connection.id == id).ok_or("The program has ended.")?;
    connection.stream.write_all(&frame(&json)).map_err(|e| format!("Cannot reach the program: {e}"))
}

/// Closes connection `id`, if it is still the open one. A late close for an older one does nothing.
#[tauri::command]
pub fn debugger_close(state: tauri::State<Debuggers>, id: u64) {
    let Ok(mut current) = state.current.lock() else { return };
    if current.as_ref().is_some_and(|connection| connection.id == id) {
        *current = None; // Dropping `Connection` hangs up.
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What the script says about a file holding `code`, read with this machine's Python.
    fn first_line_of(code: &str) -> FirstLine {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("habits.py");
        std::fs::write(&file, code).unwrap();
        read_first_line(Path::new("python3"), dir.path(), &file.to_string_lossy()).unwrap()
    }

    #[test]
    fn stepping_starts_on_the_first_line_that_does_something() {
        assert_eq!(first_line_of("\"\"\"Habits.\"\"\"\n\n# A note\nimport json\n").line, Some(4));
        assert_eq!(first_line_of("@cached\ndef streak():\n    pass\n").line, Some(1));
        assert_eq!(first_line_of("# Nothing yet\n").line, None);
    }

    #[test]
    fn a_file_python_cannot_read_says_where() {
        let broken = first_line_of("x = 1\nif x\n    print(x)\n");
        assert_eq!((broken.line, broken.error.is_some()), (Some(2), true));
    }

    #[test]
    fn each_line_is_explained_in_plain_words() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("habits.py"), "").unwrap();
        let file = dir.path().join("main.py");
        let code = "import json\nfrom habits import streak\n\ndef total(days):\n    count = 0\n    for day in days:\n        count += 1\n    return count\n\nname = input('Name? ')\nif total([1]) > 0:\n    print(name, streak(name))\njson.dumps(\n    [1],\n)\n";
        std::fs::write(&file, code).unwrap();
        let lines = explain_lines(Path::new("python3"), dir.path(), &file.to_string_lossy()).unwrap();
        let says = |line: &str| lines[line]["says"].as_str().unwrap().to_string();
        assert_eq!(says("2"), "Get `streak` from `habits`, so this file can use it.");
        assert_eq!(says("4"), "Remember the function `total()` for later. The lines inside it run only when it is called.");
        assert_eq!(says("5"), "Store `0` as `count`.");
        assert_eq!(says("6"), "Take the next item of `days` and call it `day`. When there are none left, the loop ends.");
        assert_eq!(says("7"), "Add `1` to `count`.");
        assert_eq!(says("8"), "Finish `total()` and give back `count`.");
        assert_eq!(says("10"), "Ask a question in the Terminal, wait for the answer, and store it as `name`.");
        assert_eq!(says("11"), "Check `total([1]) > 0`, to decide whether the indented lines run.");
        assert_eq!(says("12"), "Show `name`, `streak(name)` in the Terminal.");
        assert_eq!(says("14"), says("13"), "every line of a long call has its words");
        // Only the person's own functions can be gone into: here, or in a file of the project.
        assert_eq!((&lines["11"]["goes_into"], &lines["12"]["goes_into"]), (&serde_json::json!(["total"]), &serde_json::json!(["streak"])));
        assert_eq!((&lines["10"]["goes_into"], &lines["13"]["goes_into"]), (&serde_json::json!([]), &serde_json::json!([])));
    }

    #[test]
    fn the_starter_sits_beside_each_versions_debugpy() {
        let dir = tempfile::tempdir().unwrap();
        // The script finds debugpy in the folder of its own Python's version, next to itself.
        let starter = write_starter(&dir.path().join("3.12")).unwrap();
        assert_eq!(starter, dir.path().join("start.py"));
        assert!(std::fs::read_to_string(starter).unwrap().contains("--wait-for-client"));
    }

    #[test]
    fn each_python_version_has_its_own_debugpy() {
        assert!(debugpy_folder_for("3.12").unwrap().ends_with("Library/Application Support/Huginn/debugpy/3.12"));
    }

    #[test]
    fn connecting_waits_for_the_program_and_gives_up_with_a_next_step() {
        let port = free_port().unwrap();
        let late = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(250));
            TcpListener::bind(("127.0.0.1", port)).unwrap().accept().unwrap()
        });
        assert!(connect(port, Duration::from_secs(5)).is_ok());
        drop(late.join().unwrap());
        assert!(connect(free_port().unwrap(), Duration::from_millis(50)).unwrap_err().contains("Terminal"));
    }
}
