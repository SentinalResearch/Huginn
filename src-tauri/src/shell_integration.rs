//! `terminal` module: lets the terminal know when each command starts and how it ended.
//!
//! zsh is told to read its start-up files from a folder of ours (its own `ZDOTDIR` setting).
//! Ours run the person's files first, then print an invisible mark before and after each command,
//! which the UI turns into tags such as "✓ 0.4s" and "✕ exit 1". This is how VS Code does it too.
//! Nothing in the person's home folder is changed, and other terminals are not affected.
//!
//! Rejected: typing the set-up into the shell (it would show, and end up in the history), and
//! editing ~/.zshrc. Other shells (bash, fish) start as before and simply have no tags.
//! Used by terminal.rs. The scripts are in the shell_integration/ folder.

use std::fs;
use std::path::Path;

/// Our start-up files: the name zsh looks for, and the text.
const ZSH_FILES: [(&str, &str); 3] = [
    (".zshenv", include_str!("shell_integration/zshenv.zsh")),
    (".zprofile", include_str!("shell_integration/zprofile.zsh")),
    (".zshrc", include_str!("shell_integration/zshrc.zsh")),
];

/// The environment variables that make a new `shell` print the marks.
///
/// `folder` is where our start-up files go (written each time, so an update of the app reaches
/// them); `user_zdotdir` is the person's own `ZDOTDIR`, if set.
/// Returns no variables for a shell other than zsh.
/// Errors: the files can't be written. The terminal then works as before, without tags.
pub fn prepare(shell: &str, folder: &Path, user_zdotdir: Option<String>) -> Result<Vec<(&'static str, String)>, String> {
    if shell != "zsh" {
        return Ok(vec![]);
    }
    fs::create_dir_all(folder).map_err(|e| format!("Cannot create the terminal's folder: {e}"))?;
    for (name, text) in ZSH_FILES {
        fs::write(folder.join(name), text).map_err(|e| format!("Cannot write the terminal's {name}: {e}"))?;
    }
    let ours = folder.to_string_lossy().into_owned();
    Ok(vec![("ZDOTDIR", ours.clone()), ("HUGINN_ZDOTDIR", ours), ("HUGINN_USER_ZDOTDIR", user_zdotdir.unwrap_or_default())])
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    #[test]
    fn other_shells_start_as_before() {
        assert_eq!(prepare("bash", Path::new("/nowhere/at/all"), None), Ok(vec![]));
    }

    /// Runs a real login zsh with a pretend home folder. Skipped where zsh is not installed.
    #[test]
    fn a_real_zsh_runs_the_persons_files_and_marks_each_command() {
        if Command::new("zsh").arg("--version").output().is_err() {
            return;
        }
        let home = std::env::temp_dir().join(format!("huginn-zsh-{}", std::process::id()));
        fs::create_dir_all(&home).unwrap();
        // The last file switches the prompt off, so only what the commands print is left.
        for (name, text) in [(".zshenv", "ORDER=env"), (".zprofile", "ORDER+=-profile"), (".zshrc", "ORDER+=-rc; HISTFILE=$ZDOTDIR/mine"), (".zlogin", "ORDER+=-login; PROMPT='%n@%m %1~ %# '")] {
            fs::write(home.join(name), text).unwrap();
        }
        let variables = prepare("zsh", &home.join("ours"), None).unwrap();
        let script = "print \"order=$ORDER zdotdir=[$ZDOTDIR]\"\nfalse\nprint -r -- \"prompt=$PROMPT\"\n";
        let input = home.join("input");
        fs::write(&input, script).unwrap();
        let output = Command::new("zsh").args(["-l", "-i"]).env_remove("ZDOTDIR").env("HOME", &home).envs(variables).stdin(fs::File::open(&input).unwrap()).output().unwrap();
        let text = String::from_utf8_lossy(&output.stdout).into_owned();
        fs::remove_dir_all(&home).unwrap();

        assert!(text.contains("order=env-profile-rc-login zdotdir=[]"), "{text:?}");
        assert!(text.contains("\u{1b}]4861;start\u{7}order="), "{text:?}");
        assert!(text.contains("\u{1b}]4861;end;0\u{7}") && text.contains("\u{1b}]4861;end;1\u{7}"), "{text:?}");
        assert!(text.contains("prompt=%B%F{blue}%1~%f%b %(?.%F{green}.%F{red})%#%f "), "{text:?}");
    }
}
