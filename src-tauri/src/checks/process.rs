//! `checks` module, Rust half: runs a program (pytest, Ruff) and collects what it printed,
//! with a time limit so a stuck test can never hang the app.
//!
//! Used by `checks.rs` and `code_map.rs`. The standard library has no "wait with a timeout", so this file
//! polls the process every few milliseconds instead of adding a crate for it.

use std::io::Read;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

/// How often to check whether the program has finished. Short enough to feel instant.
const POLL_INTERVAL: Duration = Duration::from_millis(40);

/// What a finished (or stopped) program left behind.
#[derive(Debug, Default)]
pub struct ProcessOutput {
    /// The exit code, or `None` when the program was stopped or killed by a signal.
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    /// True when the program ran past the time limit and was stopped.
    pub timed_out: bool,
}

/// Runs `program` with `args` in folder `cwd`, waiting at most `limit`.
///
/// Side effects: starts a process; kills it if it runs past `limit`.
/// Errors: the program cannot be started (for example it does not exist).
pub fn run_with_limit(program: &Path, args: &[&str], cwd: &Path, limit: Duration) -> std::io::Result<ProcessOutput> {
    run(program, args, cwd, limit, None)
}

/// Like `run_with_limit`, but writes `input` to the program's standard input first (then closes
/// it). Used by `ruff format -`, which formats the text it is given instead of a file on disk.
pub fn run_with_input(program: &Path, args: &[&str], cwd: &Path, limit: Duration, input: &str) -> std::io::Result<ProcessOutput> {
    run(program, args, cwd, limit, Some(input))
}

/// Starts the program, feeds it `input` if any, and collects its output (see `run_with_limit`).
fn run(program: &Path, args: &[&str], cwd: &Path, limit: Duration, input: Option<&str>) -> std::io::Result<ProcessOutput> {
    let mut child = Command::new(program)
        .args(args)
        .current_dir(cwd)
        // Plain text only: color codes would end up in the messages we show.
        .env("NO_COLOR", "1")
        .env("PY_COLORS", "0")
        .stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        // Its own process group, so a timeout can stop the program *and* anything it started
        // (pytest can start helper processes that would otherwise keep running).
        .process_group(0)
        .spawn()?;

    // Read both pipes on their own threads. If nobody reads them, a chatty program fills the
    // pipe buffer and blocks forever, which would look like a timeout.
    let stdout_reader = read_in_background(child.stdout.take());
    let stderr_reader = read_in_background(child.stderr.take());
    // Write the input on its own thread too, for the same reason: a big input could fill the
    // pipe while the program waits for us to read its output. Dropping the pipe closes it.
    let writer = child.stdin.take().zip(input.map(str::to_owned)).map(|(mut stdin, text)| {
        std::thread::spawn(move || {
            use std::io::Write;
            let _ = stdin.write_all(text.as_bytes());
        })
    });

    let (exit_code, timed_out) = wait_with_limit(&mut child, limit)?;
    if let Some(writer) = writer {
        let _ = writer.join();
    }
    Ok(ProcessOutput {
        exit_code,
        stdout: stdout_reader.join().unwrap_or_default(),
        stderr: stderr_reader.join().unwrap_or_default(),
        timed_out,
    })
}

/// Waits for `child` to finish, killing it after `limit`. Returns (exit code, timed out).
fn wait_with_limit(child: &mut Child, limit: Duration) -> std::io::Result<(Option<i32>, bool)> {
    let started = Instant::now();
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok((status.code(), false));
        }
        if started.elapsed() > limit {
            stop_process_group(child);
            let _ = child.wait();
            return Ok((None, true));
        }
        std::thread::sleep(POLL_INTERVAL);
    }
}

/// Kills `child` and every process in its group. A negative pid tells `kill` "the whole group".
/// `/bin/kill` is used so we need no extra crate for the system call; if it fails we still kill
/// the child itself. Errors are ignored: the process may already have exited.
fn stop_process_group(child: &mut Child) {
    let group = format!("-{}", child.id());
    let _ = Command::new("/bin/kill").args(["-KILL", "--", &group]).status();
    let _ = child.kill();
}

/// Reads a pipe to the end on a new thread, so the caller can wait for the process meanwhile.
fn read_in_background(pipe: Option<impl Read + Send + 'static>) -> JoinHandle<String> {
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        if let Some(mut pipe) = pipe {
            let _ = pipe.read_to_end(&mut bytes);
        }
        // Programs can print invalid UTF-8; show it with replacement marks rather than failing.
        String::from_utf8_lossy(&bytes).into_owned()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collects_output_and_exit_code() {
        let dir = tempfile::tempdir().unwrap();
        let output = run_with_limit(Path::new("/bin/sh"), &["-c", "echo hi; echo oops >&2; exit 3"], dir.path(), Duration::from_secs(5)).unwrap();
        assert_eq!(output.stdout.trim(), "hi");
        assert_eq!(output.stderr.trim(), "oops");
        assert_eq!(output.exit_code, Some(3));
        assert!(!output.timed_out);
    }

    #[test]
    fn stops_a_program_that_runs_too_long() {
        let dir = tempfile::tempdir().unwrap();
        let output = run_with_limit(Path::new("/bin/sh"), &["-c", "sleep 5"], dir.path(), Duration::from_millis(200)).unwrap();
        assert!(output.timed_out);
        assert_eq!(output.exit_code, None);
    }

    #[test]
    fn a_missing_program_is_an_error() {
        let dir = tempfile::tempdir().unwrap();
        assert!(run_with_limit(Path::new("/no/such/program"), &[], dir.path(), Duration::from_secs(1)).is_err());
    }

    #[test]
    fn input_reaches_the_program() {
        let dir = tempfile::tempdir().unwrap();
        let output = run_with_input(Path::new("/bin/cat"), &[], dir.path(), Duration::from_secs(5), "x = 1\n").unwrap();
        assert_eq!(output.stdout, "x = 1\n");
        assert_eq!(output.exit_code, Some(0));
    }
}
