//! `setup_check` module, Rust half: what this Mac has, found once per check.
//!
//! The Setup check and its Fix plans both need the same facts: the Pythons (newest first), and
//! whether uv, Conda and Homebrew are installed. `Machine::find` looks once; status.rs reads it
//! for the rows (including the `tools = detect("uv", "conda", "brew")` line) and install.rs
//! picks each Fix's command from it. Tests build a `Machine` by hand instead, so they do not
//! depend on what the test computer has.
//!
//! Looking only reads folders and runs `<python> --version`; it never installs anything.

use crate::checks::huginn_tools_dir;
use crate::project_setup::{find_conda, find_pythons, home_folder};
use std::path::PathBuf;

/// Where Homebrew puts its `brew` program on Apple Silicon and on Intel Macs.
const BREW_PLACES: [&str; 2] = ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"];

/// Where uv's installer, cargo and Homebrew put the `uv` program, relative to the home folder
/// (`~/`) or absolute.
const UV_PLACES: [&str; 4] = ["~/.local/bin/uv", "~/.cargo/bin/uv", "/opt/homebrew/bin/uv", "/usr/local/bin/uv"];

/// What this Mac has, for the checks and the Fix plans.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Machine {
    /// Every Python 3 found, newest first (`project_setup`'s detection).
    pub pythons: Vec<PathBuf>,
    /// The newest Python's version, "3.12.4", when there is one.
    pub python_version: Option<String>,
    /// The `uv` program, when installed. Installs then go through uv.
    pub uv: Option<PathBuf>,
    /// The `conda` program, when installed.
    pub conda: Option<PathBuf>,
    /// The `brew` program, when installed.
    pub brew: Option<PathBuf>,
    /// Huginn's own tools environment (it may not exist yet). `None` only without $HOME.
    pub tools_dir: Option<PathBuf>,
}

impl Machine {
    /// Looks at this Mac. Side effects: runs `<python> --version` for each Python found.
    pub fn find() -> Machine {
        let found = find_pythons();
        let python_version = found.first().map(|python| python.version.clone());
        Machine {
            pythons: found.into_iter().map(|python| PathBuf::from(python.path)).collect(),
            python_version,
            uv: first_file(&UV_PLACES),
            conda: find_conda(),
            brew: first_file(&BREW_PLACES),
            tools_dir: huginn_tools_dir(),
        }
    }
}

/// The first of `places` that is a file, with `~/` meaning the home folder.
fn first_file(places: &[&str]) -> Option<PathBuf> {
    let home = home_folder();
    places
        .iter()
        .map(|place| match place.strip_prefix("~/") {
            Some(rest) => home.join(rest),
            None => PathBuf::from(place),
        })
        .find(|path| path.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finding_never_panics_and_versions_match_pythons() {
        let machine = Machine::find();
        // A version is known exactly when a Python was found.
        assert_eq!(machine.python_version.is_some(), !machine.pythons.is_empty());
        assert!(machine.tools_dir.unwrap().ends_with("Library/Application Support/Huginn/tools"));
    }
}
