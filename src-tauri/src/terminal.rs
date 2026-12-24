//! `terminal` module, Rust half: runs real shell sessions for the terminal panel.
//!
//! How it works:
//! 1. `terminal_open` starts the person's login shell inside a pseudo-terminal (PTY), so
//!    programs behave as they would in Terminal.app (colors, prompts, Ctrl+C).
//! 2. A background thread reads everything the shell prints and sends it to the UI as a
//!    `terminal-output` event. The UI draws it with xterm.js.
//! 3. Keys the person types come back through `terminal_write`.
//!
//! Full module docs (both halves): src/modules/terminal/README.md.
//! All portable-pty calls are in this one file.
//!
//! shell_integration.rs makes zsh say when each command starts and ends, for the tags.
//! Later, the `run_records` module can use the same marks to record each command and its result.

use crate::shell_integration;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

/// Name of the event that carries shell output to the UI. The UI listens for this exact name.
pub const OUTPUT_EVENT: &str = "terminal-output";

/// Name of the event sent once when a shell exits, so the UI can say so.
pub const EXIT_EVENT: &str = "terminal-exit";

/// How many bytes to read from the shell at a time. 8 KB is plenty for interactive output.
const READ_BUFFER_BYTES: usize = 8 * 1024;

/// Shell used if the `SHELL` environment variable is missing. zsh is the macOS default.
const FALLBACK_SHELL: &str = "/bin/zsh";

/// One running shell: the PTY we resize, the pipe we type into, and the process we stop.
struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

/// All open shells, by id. Registered once as Tauri state in `lib.rs`.
#[derive(Default)]
pub struct TerminalSessions {
    sessions: Mutex<HashMap<u32, Session>>,
    next_id: AtomicU32,
}

/// A chunk of shell output, as the UI receives it in an `OUTPUT_EVENT`.
#[derive(Clone, Serialize)]
pub struct OutputChunk {
    /// Which terminal it belongs to.
    pub id: u32,
    /// The text the shell printed, including color codes that xterm.js understands.
    pub data: String,
}

/// Starts a new shell in folder `cwd` with a window of `cols` by `rows` characters.
///
/// Returns the new terminal's id, used by the other terminal commands.
/// Side effects: starts a process and a reader thread; emits `OUTPUT_EVENT` and `EXIT_EVENT`.
/// Errors: the PTY or the shell cannot be started.
#[tauri::command]
pub fn terminal_open(
    app: AppHandle,
    sessions: State<'_, TerminalSessions>,
    cwd: String,
    cols: u16,
    rows: u16,
) -> Result<u32, String> {
    let pair = native_pty_system()
        .openpty(window_size(cols, rows))
        .map_err(|e| format!("Cannot open a terminal: {e}"))?;

    let shell = shell_path();
    let mut command = CommandBuilder::new(&shell);
    // `-l` makes it a login shell, so the person's PATH (Homebrew, uv, pyenv) is loaded.
    command.arg("-l");
    command.cwd(cwd);
    // Tells programs they can use colors: TERM for most, COLORTERM for full color, CLICOLOR for
    // macOS's own tools (without it `ls` prints folders and files alike).
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    command.env("CLICOLOR", "1");
    // Without this, a Huginn started from Terminal.app passes that name on, and macOS's zsh files
    // then save and restore Terminal.app's sessions from here.
    command.env("TERM_PROGRAM", "Huginn");
    for (name, value) in integration_variables(&app, &shell) {
        command.env(name, value);
    }

    let child = pair
        .slave
        .spawn_command(command)
        .map_err(|e| format!("Cannot start the shell: {e}"))?;
    let reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    let id = sessions.next_id.fetch_add(1, Ordering::SeqCst);
    spawn_output_reader(app, id, reader);

    sessions
        .sessions
        .lock()
        .map_err(|_| "Terminal state is broken".to_string())?
        .insert(id, Session { master: pair.master, writer, child });
    Ok(id)
}

/// Sends `data` (keys the person typed, or a pasted command) to terminal `id`.
///
/// Errors: no such terminal, or the shell has closed its input.
#[tauri::command]
pub fn terminal_write(sessions: State<'_, TerminalSessions>, id: u32, data: String) -> Result<(), String> {
    with_session(&sessions, id, |session| {
        session.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())
    })
}

/// Tells terminal `id` its window is now `cols` by `rows` characters, so text wraps correctly.
///
/// Errors: no such terminal.
#[tauri::command]
pub fn terminal_resize(sessions: State<'_, TerminalSessions>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    with_session(&sessions, id, |session| {
        session.master.resize(window_size(cols, rows)).map_err(|e| e.to_string())
    })
}

/// Stops the shell in terminal `id` and forgets it. Closing a terminal that is already gone is fine.
#[tauri::command]
pub fn terminal_close(sessions: State<'_, TerminalSessions>, id: u32) -> Result<(), String> {
    let removed = sessions
        .sessions
        .lock()
        .map_err(|_| "Terminal state is broken".to_string())?
        .remove(&id);
    if let Some(mut session) = removed {
        // The shell may already have exited; that is not an error.
        let _ = session.child.kill();
    }
    Ok(())
}

/// The name of the shell new terminals start, e.g. "zsh", for the panel's "zsh · .venv" label.
/// Never fails: falls back to the macOS default shell.
#[tauri::command]
pub fn terminal_shell_name() -> String {
    shell_name(&shell_path())
}

/// The variables for the tags on each command (see shell_integration.rs). A problem there is only
/// logged: a terminal without tags is better than no terminal.
fn integration_variables(app: &AppHandle, shell: &str) -> Vec<(&'static str, String)> {
    let folder = app.path().app_data_dir().map(|folder| folder.join("shell-integration").join("zsh"));
    folder
        .map_err(|e| e.to_string())
        .and_then(|folder| shell_integration::prepare(&shell_name(shell), &folder, std::env::var("ZDOTDIR").ok()))
        .unwrap_or_else(|error| {
            eprintln!("Terminal tags are off: {error}");
            vec![]
        })
}

/// The person's shell from `$SHELL`, or zsh when it is not set.
fn shell_path() -> String {
    std::env::var("SHELL").unwrap_or_else(|_| FALLBACK_SHELL.to_string())
}

/// The last part of a shell path: "/bin/zsh" -> "zsh".
fn shell_name(path: &str) -> String {
    path.rsplit('/').next().unwrap_or(path).to_string()
}

/// Runs `action` on terminal `id` while holding the lock, so two commands never type at once.
fn with_session<T>(
    sessions: &TerminalSessions,
    id: u32,
    action: impl FnOnce(&mut Session) -> Result<T, String>,
) -> Result<T, String> {
    let mut map = sessions.sessions.lock().map_err(|_| "Terminal state is broken".to_string())?;
    let session = map.get_mut(&id).ok_or_else(|| format!("No terminal with id {id}"))?;
    action(session)
}

/// Builds the size value portable-pty wants. Pixel sizes are unused on macOS, so they stay 0.
fn window_size(cols: u16, rows: u16) -> PtySize {
    PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }
}

/// Starts the thread that forwards shell output to the UI until the shell exits.
fn spawn_output_reader(app: AppHandle, id: u32, mut reader: Box<dyn Read + Send>) {
    std::thread::spawn(move || {
        let mut buffer = [0u8; READ_BUFFER_BYTES];
        // Bytes of a character that was cut in half at the end of the last read.
        let mut leftover: Vec<u8> = Vec::new();
        loop {
            match reader.read(&mut buffer) {
                // 0 bytes or an error means the shell closed its output: it has exited.
                Ok(0) | Err(_) => break,
                Ok(count) => {
                    leftover.extend_from_slice(&buffer[..count]);
                    let text = take_complete_text(&mut leftover);
                    if !text.is_empty() {
                        let _ = app.emit(OUTPUT_EVENT, OutputChunk { id, data: text });
                    }
                }
            }
        }
        let _ = app.emit(EXIT_EVENT, id);
    });
}

/// Removes and returns the longest prefix of `bytes` that is complete UTF-8 text.
///
/// Why: a read can end in the middle of a multi-byte character (an emoji, an accented
/// letter). Sending half a character would show a garbage symbol, so the incomplete
/// tail stays in `bytes` and is finished by the next read. Bytes that can never be valid
/// are replaced with the standard "?" symbol instead of blocking output forever.
fn take_complete_text(bytes: &mut Vec<u8>) -> String {
    let valid_up_to = match std::str::from_utf8(bytes) {
        Ok(_) => bytes.len(),
        // `error_len() == None` means "the text just stopped early": keep the tail for next time.
        Err(error) if error.error_len().is_none() => error.valid_up_to(),
        // Truly invalid bytes: convert everything, with replacement symbols.
        Err(_) => bytes.len(),
    };
    let complete: Vec<u8> = bytes.drain(..valid_up_to).collect();
    String::from_utf8_lossy(&complete).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shell_name_is_the_last_part_of_the_path() {
        assert_eq!(shell_name("/bin/zsh"), "zsh");
        assert_eq!(shell_name("/opt/homebrew/bin/fish"), "fish");
    }

    #[test]
    fn complete_text_passes_through() {
        let mut bytes = b"hello".to_vec();
        assert_eq!(take_complete_text(&mut bytes), "hello");
        assert!(bytes.is_empty());
    }

    #[test]
    fn a_character_cut_in_half_waits_for_the_rest() {
        // "é" is two bytes: 0xC3 0xA9. The first read only got the first byte.
        let mut bytes = vec![b'c', b'a', b'f', 0xC3];
        assert_eq!(take_complete_text(&mut bytes), "caf");
        assert_eq!(bytes, vec![0xC3]);

        bytes.push(0xA9);
        assert_eq!(take_complete_text(&mut bytes), "é");
    }

    #[test]
    fn invalid_bytes_do_not_block_output() {
        let mut bytes = vec![b'a', 0xFF, b'b'];
        assert_eq!(take_complete_text(&mut bytes), "a\u{FFFD}b");
        assert!(bytes.is_empty());
    }
}
